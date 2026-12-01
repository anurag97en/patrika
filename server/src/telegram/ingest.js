// Pull new posts from the Telegram channels people have added and turn them into reports.
//   text post (long enough)  → a report filed under the channel's paper name
//   link to an article       → the article is fetched and becomes a report under its own paper (The Hindu, IE, PIB…)
//   PDF / photos of pages    → an upload job (split into reports), held for a check or added straight away
import { pathToFileURL } from 'node:url';
import { q, one, run, J, istToday } from '../db.js';
import { isAdmin } from '../auth.js';
import { extractArticle } from '../ingest/fetch.js';
import { enrich } from '../ingest/enrich.js';
import { save, exists, markDoNotMiss, nextPosition } from '../ingest/pipeline.js';
import { SOURCES, DO_NOT_MISS_COUNT } from '../ingest/sources.js';
import { createUploadFromFiles, paperCode } from '../upload/jobs.js';
import { fetchChannelWeb, downloadUrl } from './web.js';
import { dispatch } from '../jobs.js';

const BACKFILL_HOURS = Number(process.env.TELEGRAM_BACKFILL_HOURS || 36);
const SKIP_HOSTS = /(^|\.)(t\.me|telegram\.me|youtube\.com|youtu\.be|instagram\.com|facebook\.com|x\.com|twitter\.com|whatsapp\.com|play\.google\.com|apps\.apple\.com|bit\.ly)$/i;
const HOST_SOURCE = [[/thehindu\.com$/, 'TH'], [/indianexpress\.com$/, 'IE'], [/pib\.gov\.in$/, 'PIB']];

const log = { run: (...a) => run('INSERT INTO telegram_items (channel_id, msg_id, kind, ref, status, detail, article_slug, upload_id) VALUES (?,?,?,?,?,?,?,?)', a) };
const LOCK_MINUTES = 20;

function sourceForUrl(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const hit = HOST_SOURCE.find(([re]) => re.test(host));
  if (hit) return { code: hit[0], name: SOURCES[hit[0]].name };
  const label = host.split('.').slice(-2, -1)[0] || host;
  const name = label.charAt(0).toUpperCase() + label.slice(1);
  return { code: paperCode(name), name };
}

export function postToArticle(text) {
  const lines = text.split('\n').map((l) => l.trim());
  const firstBreak = lines.findIndex((l, i) => i > 0 && l);
  let title = lines[0].replace(/[*_~]+/g, '').replace(/^[^\p{L}\p{N}“"‘']+/u, '').trim();
  let rest = lines.slice(1).join('\n');
  if (title.length > 140 || firstBreak < 0) {
    const s = text.match(/^(.{20,140}?[.!?])\s/s);
    title = (s ? s[1] : text.slice(0, 100) + '…').replace(/\s+/g, ' ');
    rest = text;
  }
  const blocks = rest.includes('\n\n') ? rest.split(/\n\s*\n/) : rest.split('\n');
  const paragraphs = blocks.map((b) => b.replace(/\s*\n\s*/g, ' ').replace(/^[•▪◾️🔸🔹👉➡️✅\-–\s]+/u, '').trim())
    .filter((p) => p.length > 15 && !/^(join|follow|subscribe|share)\b.*(telegram|channel|@)/i.test(p) && !/^@\w+$/.test(p) && !/^#\w+/.test(p));
  return { title, paragraphs };
}

async function saveArticle(channel, raw, edition, ownerId) {
  const e = await enrich({ title: raw.title, paragraphs: raw.paragraphs, typeHint: raw.typeHint || 'news', source: raw.sourceName });
  if (e.relevance <= 2) return { skipped: `low relevance (${e.relevance})` };
  const id = await save(raw, e, { edition, position: await nextPosition(edition), ownerId });
  return { id, relevance: e.relevance, slug: (await one('SELECT slug FROM articles WHERE id=?', [id])).slug };
}

export async function runChannel(channelId, { logLine = () => {}, fetcher = null, deadline = Infinity } = {}) {
  // one run per channel at a time, across all servers
  const ch = await one(`UPDATE telegram_channels SET running_since=now() WHERE id=? AND (running_since IS NULL OR running_since < now() - interval '${LOCK_MINUTES} minutes') RETURNING *`, [channelId]);
  if (!ch) return { skipped: true };
  const owner = await one('SELECT * FROM users WHERE id=?', [ch.owner_id]);
  const publicToAll = ch.visibility === 'public' && await isAdmin(owner);
  const ownerId = publicToAll ? null : ch.owner_id;
  const take = new Set(J(ch.take, []));
  let paperName = ch.paper_name || ch.title || `@${ch.handle}`;
  let added = 0, lastId = ch.last_id, more = false;
  const fresh = [];
  try {
    const { title, messages } = fetcher ? await fetcher(ch) : ch.mode === 'client'
      ? await (await import('./client.js')).fetchChannelClient(ch.handle, ch.last_id) : await fetchChannelWeb(ch.handle, ch.last_id);
    if (!ch.paper_name && title) paperName = title;
    const cutoff = ch.last_id ? 0 : Date.now() - BACKFILL_HOURS * 3600e3;
    logLine(`@${ch.handle}: ${messages.length} new post(s)`);

    // photos sent as an album arrive as several messages: treat them as one upload
    const groups = [];
    for (const m of messages) {
      const g = groups[groups.length - 1];
      if (m.groupedId && g && g.groupedId === m.groupedId) { g.files.push(...m.files); g.text ||= m.text; g.links.push(...m.links); }
      else groups.push({ ...m, files: [...(m.files || [])], links: [...m.links] });
    }

    for (const m of groups) {
      if (Date.now() > deadline) { more = true; break; }
      lastId = Math.max(lastId, m.id);
      if (m.date && m.date.getTime() < cutoff) continue;
      const edition = istToday(m.date || new Date());

      // 1) links to articles
      let linked = 0;
      if (take.has('links')) {
        for (const url of m.links) {
          let host; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { continue; }
          if (SKIP_HOSTS.test(host)) continue;
          if (await exists(url)) { await log.run(ch.id, m.id, 'link', url, 'skipped', 'already in the archive', null, null); continue; }
          try {
            const a = await extractArticle(url);
            if (a.paragraphs.length < 3) { await log.run(ch.id, m.id, 'link', url, 'skipped', 'too little text on the page (paywall?)', null, null); continue; }
            const src = sourceForUrl(url);
            const title = a.title || a.paragraphs[0].slice(0, 100);
            const r = await saveArticle(ch, { source: src.code, sourceName: src.name, url, title, paragraphs: a.paragraphs, author: a.author, image: a.image }, edition, ownerId);
            if (r.skipped) await log.run(ch.id, m.id, 'link', url, 'skipped', r.skipped, null, null);
            else { await log.run(ch.id, m.id, 'link', url, 'added', title, r.slug, null); added++; linked++; fresh.push([edition, r.id, r.relevance]); }
          } catch (e) { await log.run(ch.id, m.id, 'link', url, 'error', e.message, null, null); }
        }
      }

      // 2) the post's own text
      const words = m.text ? m.text.split(/\s+/).length : 0;
      if (take.has('text') && words >= ch.min_words && !(linked && words < ch.min_words * 2)) {
        const { title, paragraphs } = postToArticle(m.text);
        if (await exists(m.url)) await log.run(ch.id, m.id, 'text', m.url, 'skipped', 'already in the archive', null, null);
        else if (paragraphs.length) {
          try {
            const r = await saveArticle(ch, { source: paperCode(paperName), sourceName: paperName, url: m.url, title, paragraphs }, edition, ownerId);
            if (r.skipped) await log.run(ch.id, m.id, 'text', m.url, 'skipped', r.skipped, null, null);
            else { await log.run(ch.id, m.id, 'text', m.url, 'added', title, r.slug, null); added++; fresh.push([edition, r.id, r.relevance]); }
          } catch (e) { await log.run(ch.id, m.id, 'text', m.url, 'error', e.message, null, null); }
        }
      } else if (take.has('text') && m.text && !linked && !m.files.length) {
        await log.run(ch.id, m.id, 'text', m.url, 'skipped', `short post (${words} words)`, null, null);
      }

      // 3) PDFs and photos of pages → an upload job
      const files = (m.files || []).filter((f) => (f.kind === 'pdf' ? take.has('pdfs') : take.has('photos')));
      for (const f of files.filter((x) => x.tooBig)) await log.run(ch.id, m.id, f.kind, f.name, 'skipped', `file too large (${f.size})`, null, null);
      for (const d of m.docs || []) if (take.has('pdfs')) await log.run(ch.id, m.id, 'pdf', d.name, 'skipped', 'files need the Telegram account mode to download', null, null);
      const ok = files.filter((x) => !x.tooBig);
      if (ok.length) {
        try {
          const saved = [];
          for (const f of ok) {
            const data = f.download ? await f.download() : await downloadUrl(f.fetchUrl);
            const ext = /\.\w{2,4}$/.test(f.name) ? '' : f.kind === 'pdf' ? '.pdf' : '.jpg';
            saved.push({ data: Buffer.from(data), name: f.name + ext, mime: f.kind === 'pdf' ? 'application/pdf' : 'image/jpeg' });
          }
          // a set of page photos is one paper; PDFs are each their own paper
          const batches = ok.every((x) => x.kind === 'photo') ? [saved] : saved.map((x) => [x]);
          for (const files of batches) {
            const id = await createUploadFromFiles({ userId: ch.owner_id, files, paperName, edition, visibility: publicToAll ? 'public' : 'private', autoPublish: !!ch.auto_publish }, { deadline });
            const u = await one('SELECT status, published, error FROM uploads WHERE id=?', [id]);
            const status = u.status === 'done' ? 'added' : ['review', 'needs-ocr', 'publishing'].includes(u.status) ? 'review' : 'error';
            if (u.status === 'done') added += u.published;
            const detail = { done: `${u.published} reports added`, review: 'waiting for your check', 'needs-ocr': 'open it on the Upload page to read the photos', publishing: 'still being added' }[u.status] || u.error;
            await log.run(ch.id, m.id, files[0].name.endsWith('.pdf') ? 'pdf' : 'photo', files.map((x) => x.name).join(', '), status, detail, null, id);
          }
        } catch (e) { await log.run(ch.id, m.id, 'file', ok.map((x) => x.name).join(', '), 'error', e.message, null, null); }
      }
    }

    if (publicToAll) {
      const byEd = {};
      for (const [ed, id, rel] of fresh) (byEd[ed] ||= []).push([id, rel]);
      for (const [ed, list] of Object.entries(byEd)) await markDoNotMiss(ed, list.sort((a, b) => b[1] - a[1]).map((x) => x[0]), DO_NOT_MISS_COUNT);
    }
    await run('UPDATE telegram_channels SET title=COALESCE(?, title), last_id=?, last_checked=now(), last_error=NULL, added=added+?, running_since=NULL WHERE id=?', [title || null, lastId, added, ch.id]);
    logLine(`@${ch.handle}: added ${added}${more ? ', more to come' : ''}`);
    if (more) await dispatch({ type: 'telegram', channelId: ch.id });
    return { added, lastId, more };
  } catch (e) {
    await run('UPDATE telegram_channels SET last_checked=now(), last_error=?, running_since=NULL WHERE id=?', [e.message.slice(0, 500), ch.id]);
    logLine(`@${ch.handle}: ${e.message}`);
    return { error: e.message };
  }
}

export async function runAllChannels(opts = {}) {
  const out = {};
  for (const c of await q('SELECT id, handle FROM telegram_channels WHERE enabled=1 ORDER BY last_checked NULLS FIRST')) {
    if (Date.now() > (opts.deadline ?? Infinity)) { await dispatch({ type: 'telegram' }); break; }
    out[c.handle] = await runChannel(c.id, opts);
  }
  return out;
}

/** Background job: one channel ({channelId}) or all enabled ones. */
export async function telegramJob({ channelId }, { deadline } = {}) {
  return channelId ? runChannel(channelId, { deadline, logLine: console.log }) : runAllChannels({ deadline, logLine: console.log });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runAllChannels({ logLine: console.log }).then((r) => { console.log(r); process.exit(0); });
}
