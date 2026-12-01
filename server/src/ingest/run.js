// The morning news run, in three steps that survive being cut short:
//   1. list new items from the feeds into ingest_queue
//   2. read and mark each queued item (stored as 'ready' with its marking)
//   3. keep the best N for the edition, save them in reading order, pick the must-reads
// On Netlify this runs in the background function; when its time runs out it queues itself again.
//   node src/ingest/run.js [--since-hours 30] [--edition YYYY-MM-DD]
import { pathToFileURL } from 'node:url';
import { q, one, run, istToday } from '../db.js';
import { listCandidates, extractArticle } from './fetch.js';
import { enrich, llmEnabled } from './enrich.js';
import { save, exists, markDoNotMiss, nextPosition } from './pipeline.js';
import { MAX_PER_EDITION, DO_NOT_MISS_COUNT } from './sources.js';
import { dispatch } from '../jobs.js';

const TYPE_ORDER = { news: 0, explained: 1, editorial: 2, feature: 3 };

async function enqueue(edition, sinceHours, log) {
  const since = new Date(Date.now() - sinceHours * 3600e3);
  const cands = await listCandidates(since, log);
  let added = 0;
  for (const c of cands) {
    if (await exists(c.url)) continue;
    const r = await run(`INSERT INTO ingest_queue (edition, source, url, title, type_hint, author, image) VALUES (?,?,?,?,?,?,?) ON CONFLICT (url) DO NOTHING`,
      [edition, c.source, c.url, c.title, c.typeHint || null, c.author || null, c.image || null]);
    added += r.rowCount;
  }
  return { listed: cands.length, added };
}

async function processQueue(edition, { deadline, log, errors }) {
  for (;;) {
    if (Date.now() > deadline) return false;
    const item = await one(`UPDATE ingest_queue SET status='working' WHERE id = (SELECT id FROM ingest_queue WHERE edition=? AND status='pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`, [edition]);
    if (!item) return true;
    try {
      const a = await extractArticle(item.url);
      if (a.paragraphs.length < 3) { await run("UPDATE ingest_queue SET status='skipped', detail='too little text' WHERE id=?", [item.id]); continue; }
      const raw = { source: item.source, url: item.url, title: item.title, typeHint: item.type_hint, paragraphs: a.paragraphs, author: item.author || a.author, image: item.image || a.image };
      const e = await enrich({ title: item.title, paragraphs: a.paragraphs, typeHint: item.type_hint, source: item.source });
      if (e.relevance <= 2) { await run("UPDATE ingest_queue SET status='skipped', detail=? WHERE id=?", [`relevance ${e.relevance}`, item.id]); log(`  skip (relevance ${e.relevance}) ${item.title}`); continue; }
      await run("UPDATE ingest_queue SET status='ready', detail=? WHERE id=?", [JSON.stringify({ raw, e }), item.id]);
      log(`  ok [${e.gs_paper} ${e.subject}] ${item.title}`);
    } catch (err) {
      errors.push(`${item.url}: ${err.message}`);
      await run("UPDATE ingest_queue SET status='error', detail=? WHERE id=?", [err.message.slice(0, 300), item.id]);
      log(`  ERR ${item.url}: ${err.message}`);
    }
  }
}

async function finalize(edition) {
  const ready = (await q("SELECT id, detail FROM ingest_queue WHERE edition=? AND status='ready'", [edition])).map((r) => ({ id: r.id, ...JSON.parse(r.detail) }));
  const already = (await one("SELECT COUNT(*)::int AS n FROM articles WHERE edition=? AND owner_id IS NULL AND upload_id IS NULL AND source_url NOT LIKE 'sample:%' AND source_url NOT LIKE 'https://t.me/%'", [edition])).n;
  ready.sort((a, b) => b.e.relevance - a.e.relevance || (b.e.mains - a.e.mains));
  const kept = ready.slice(0, Math.max(0, MAX_PER_EDITION - already));
  const dropped = ready.slice(kept.length);
  kept.sort((a, b) => TYPE_ORDER[a.e.type] - TYPE_ORDER[b.e.type]);
  const saved = [];
  let pos = await nextPosition(edition);
  for (const k of kept) {
    try { saved.push([await save(k.raw, k.e, { edition, position: pos++ }), k.e.relevance]); await run("UPDATE ingest_queue SET status='saved', detail=NULL WHERE id=?", [k.id]); }
    catch (e) { await run("UPDATE ingest_queue SET status='error', detail=? WHERE id=?", [e.message.slice(0, 300), k.id]); }
  }
  if (dropped.length) await run(`UPDATE ingest_queue SET status='dropped', detail=NULL WHERE id IN (${dropped.map(() => '?').join(',')})`, dropped.map((d) => d.id));
  if (saved.length) await markDoNotMiss(edition, saved.sort((a, b) => b[1] - a[1]).map((x) => x[0]), DO_NOT_MISS_COUNT);
  return saved.length;
}

/** Background job. type 'ingest' starts a run; 'ingest-continue' picks one up. */
export async function ingestJob(job, { deadline = Infinity, log = console.log } = {}) {
  const edition = job.edition || istToday();
  const errors = [];
  let logId = job.logId;
  if (job.type === 'ingest') {
    log(`News run for ${edition} (AI marking: ${llmEnabled() ? 'on' : 'off, rules only'})`);
    await run("UPDATE ingest_queue SET status='pending' WHERE edition=? AND status='working'", [edition]);
    const feedErrors = [];
    const r = await enqueue(edition, Number(job.sinceHours || 30), (l) => { if (/feed ERR/.test(l)) feedErrors.push(l.trim().replace(/^feed ERR\s*/, 'Feed: ')); log(l); });
    log(`${r.listed} items in the feeds, ${r.added} new`);
    logId = (await one('INSERT INTO ingest_log (started_at, edition, fetched, kept, errors) VALUES (now(),?,?,0,?) RETURNING id', [edition, r.added, feedErrors.slice(0, 30)])).id;
  }
  const finished = await processQueue(edition, { deadline, log, errors });
  if (errors.length && logId) await run("UPDATE ingest_log SET errors = COALESCE(errors,'[]'::jsonb) || ?::jsonb WHERE id=?", [errors.slice(0, 50), logId]);
  if (!finished) {
    log('Time is up for this run; continuing in a new one.');
    await dispatch({ type: 'ingest-continue', edition, logId });
    return { edition, continued: true };
  }
  const kept = await finalize(edition);
  if (logId) await run('UPDATE ingest_log SET finished_at=now(), kept=kept+? WHERE id=?', [kept, logId]);
  log(`Done: added ${kept} reports to ${edition}`);
  return { edition, kept, errors: errors.length };
}

/** Run the whole thing now, in this process (CLI and local timer). */
export const ingestEdition = ({ edition = istToday(), sinceHours = 30, log = console.log } = {}) => ingestJob({ type: 'ingest', edition, sinceHours }, { log });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  ingestEdition({ edition: arg('--edition'), sinceHours: Number(arg('--since-hours') || 30) })
    .then((r) => { console.log(r); process.exit(0); })
    .catch((e) => { console.error(e); process.exit(1); });
}
