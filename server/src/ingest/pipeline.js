import crypto from 'node:crypto';
import { q, one, tx } from '../db.js';
import { SUBJECTS, slugify } from '../taxonomy.js';

export const exists = async (url) => Boolean(url && (await one('SELECT 1 AS x FROM articles WHERE source_url=?', [url])));

async function bestMainsMatch(t, topic, text) {
  const rows = await t.q('SELECT * FROM mains_pyqs WHERE topic_slug=? ORDER BY year DESC', [topic]);
  if (!rows.length) return null;
  const words = new Set(text.toLowerCase().match(/[a-z]{5,}/g) || []);
  let best = null, score = 0;
  for (const r of rows) {
    const s = (r.question.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => words.has(w)).length;
    if (s > score) { score = s; best = r; }
  }
  return score >= 2 ? best : null;
}

/**
 * Persist one enriched report with all its derived knowledge, inside transaction t.
 * Returns the new article id.
 */
export async function saveReport(t, raw, e, { edition, position = 0, reads = 0, doNotMiss = false, ownerId = null, uploadId = null }) {
  const s = SUBJECTS[e.subject];
  const slug = `${slugify(e.short_title || raw.title).slice(0, 60)}-${crypto.createHash('md5').update(raw.url || raw.title + Date.now()).digest('hex').slice(0, 6)}`;
  const mainsQ = await bestMainsMatch(t, e.gs_topic, raw.title + ' ' + raw.paragraphs.join(' '));
  const mainsLink = mainsQ ? { pyq_id: mainsQ.id, adds: e.mains_adds || `A recent example for that answer: ${e.summary}` } : null;
  const row = await t.one(`INSERT INTO articles
    (slug, edition, source, source_name, source_url, type, title, short_title, kicker, author, dateline, page, image, body, marks, in_short, summary,
     gs_paper, subject, gs_topic, syllabus_tags, keywords, do_not_miss, mains, mains_link, read_minutes, reads, position, relevance, enriched_by,
     owner_id, upload_id, prelims, mains_angle, rel_prelims, rel_mains)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`, [
    slug, edition, raw.source, raw.sourceName || null, raw.url || null, e.type, raw.title, e.short_title, e.kicker,
    raw.author || null, raw.dateline || null, Number.isFinite(Number(raw.page)) && raw.page != null ? Number(raw.page) : null, raw.image || null,
    raw.paragraphs, e.marks, e.in_short, e.summary,
    e.gs_paper, e.subject, e.gs_topic, e.syllabus_tags, e.keywords, doNotMiss ? 1 : 0, e.mains ? 1 : 0, mainsLink,
    e.read_minutes, reads, position, Math.round(e.relevance ?? 5), e.enriched_by,
    ownerId, uploadId, e.prelims || {}, e.mains_angle || {}, e.rel_prelims ?? 5, e.rel_mains ?? 5,
  ]);
  const id = row.id;
  const ent = async (kind, name, meta, year, points) => {
    if (!name) return;
    const r = await t.one(`INSERT INTO entities (kind, name, meta, year, gs_paper, subject_group, points) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT (kind, name) DO UPDATE SET points = EXCLUDED.points, meta = COALESCE(EXCLUDED.meta, entities.meta) RETURNING id`,
    [kind, name.trim(), meta || null, year ? String(year) : null, s.paper, s.group, (points || []).filter(Boolean)]);
    await t.run('INSERT INTO entity_cites (entity_id, article_id) VALUES (?,?) ON CONFLICT DO NOTHING', [r.id, id]);
  };
  for (const c of e.case_laws || []) await ent('case_law', c.name, c.court, c.year, c.points);
  for (const c of e.committees || []) await ent('committee', c.name, null, c.year, c.points);
  for (const k of e.key_data || []) await ent('key_data', k.text, k.source, k.edition, []);
  for (const b of e.best_practices || []) await ent('best_practice', b.actor, null, null, b.points);
  for (const n of e.prelims?.in_news || []) await t.run('INSERT INTO in_news (article_id, edition, kind, name, note) VALUES (?,?,?,?,?)', [id, edition, n.kind, n.name, n.note || null]);
  for (const qz of e.quiz || []) await t.run('INSERT INTO quiz_questions (edition, article_id, subject, question, options, answer, explanation) VALUES (?,?,?,?,?,?,?)', [edition, id, s.group, qz.question, qz.options, qz.answer, qz.explanation || '']);
  return id;
}

export const save = (raw, e, opts) => tx((t) => saveReport(t, raw, e, opts));

export async function nextPosition(edition) {
  return (await one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM articles WHERE edition=?', [edition])).p;
}

/** Top up an edition's "Must read" list from the given ids (best first), up to n in total. */
export async function markDoNotMiss(edition, idsBestFirst, n) {
  const have = (await one('SELECT COUNT(*)::int AS c FROM articles WHERE edition=? AND do_not_miss=1 AND owner_id IS NULL', [edition])).c;
  for (const id of idsBestFirst.slice(0, Math.max(0, n - have))) await q('UPDATE articles SET do_not_miss=1 WHERE id=?', [id]);
}
