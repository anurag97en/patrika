// Background work for uploads: read stored files into candidate reports, and publish the kept ones.
import { one, run, J } from '../db.js';
import { getFile, listFiles, putFile } from '../storage.js';
import { parseUpload } from './parse.js';
import { enrich } from '../ingest/enrich.js';
import { save, nextPosition, markDoNotMiss } from '../ingest/pipeline.js';
import { DO_NOT_MISS_COUNT, SOURCES } from '../ingest/sources.js';
import { dispatch } from '../jobs.js';

export const getUpload = (id) => one('SELECT * FROM uploads WHERE id=?', [id]);
export async function setUpload(id, patch) {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  await run(`UPDATE uploads SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, [...keys.map((k) => patch[k]), id]);
}

/** Short code for a paper name: "The Tribune" -> "TRIB", "Dainik Jagran" -> "DJ". Known papers keep TH / IE / PIB. */
export function paperCode(name) {
  const known = Object.entries(SOURCES).find(([, s]) => s.name.toLowerCase() === String(name).trim().toLowerCase());
  if (known) return known[0];
  const words = String(name).replace(/^the\s+/i, '').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join('') : words[0]?.slice(0, 4) || 'UP').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'UP';
}

/** Turn raw pieces into the review list. Pieces under 40 words or without a headline start unticked. */
export function toCandidates(articles) {
  return articles.map((a, i) => {
    const paragraphs = (a.paragraphs || []).map((p) => String(p).trim()).filter(Boolean);
    const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
    return {
      id: i + 1, title: String(a.title || 'Untitled piece').slice(0, 300), author: a.author || null, dateline: a.dateline || null, page: a.page ?? null,
      type: ['news', 'explained', 'editorial', 'feature'].includes(a.type) ? a.type : undefined,
      paragraphs, words, keep: a.keep ?? (!a.untitled && words >= 40),
    };
  });
}

export const fileKey = (id, n, name) => `uploads/${id}/${String(n).padStart(3, '0')}-${String(name).replace(/[^\w.\-]+/g, '_').slice(-80)}`;

/** Store files (from Telegram) and read them right away; used inside a background job. */
export async function createUploadFromFiles({ userId, files, paperName, edition, visibility = 'private', autoPublish = false }, opts) {
  const u = await one(`INSERT INTO uploads (user_id, filename, paper_code, paper_name, edition, visibility, status, auto_publish) VALUES (?,?,?,?,?,?, 'queued', ?) RETURNING id`,
    [userId, files.map((f) => f.name).join(', ').slice(0, 400), paperCode(paperName), paperName, edition, visibility, autoPublish ? 1 : 0]);
  for (const [i, f] of files.entries()) await putFile(fileKey(u.id, i + 1, f.name), f.data, { name: f.name, mime: f.mime || '' });
  await readUploadJob({ id: u.id }, opts);
  return u.id;
}

export async function readUploadJob({ id, method = 'auto' }, opts = {}) {
  const u = await getUpload(id);
  if (!u) return;
  try {
    await setUpload(id, { status: 'parsing', progress: 'Starting', error: null });
    const keys = await listFiles(`uploads/${id}/`);
    if (!keys.length) throw new Error('No files arrived for this upload. Try uploading again.');
    const all = []; let pages = 0, used = null;
    for (const [i, key] of keys.entries()) {
      const f = await getFile(key);
      const name = f.meta.name || key.split('/').pop();
      const r = await parseUpload(f.data, name, method, (msg) => setUpload(id, { progress: keys.length > 1 ? `File ${i + 1} of ${keys.length}: ${msg}` : msg }));
      // photos uploaded together are pages of one paper, in the order given
      all.push(...r.articles.map((a) => ({ ...a, page: keys.length > 1 && r.pages === 1 ? i + 1 : a.page })));
      pages += r.pages; used = r.method;
    }
    const candidates = toCandidates(all);
    await setUpload(id, { status: 'review', pages, method: used, candidates, progress: `Found ${candidates.length} pieces. Check them, then add them to the edition.` });
    if (u.auto_publish && candidates.some((c) => c.keep)) await publishUploadJob({ id }, opts);
  } catch (e) {
    if (e.code === 'NEEDS_OCR') await setUpload(id, { status: 'needs-ocr', progress: 'Open this upload on the Upload page to read the photos in your browser.', error: null });
    else await setUpload(id, { status: 'error', error: e.message, progress: null });
  }
}

/** Mark and save each kept piece. Saved pieces carry savedId, so a job cut short picks up where it stopped. */
export async function publishUploadJob({ id }, { deadline = Infinity } = {}) {
  let u = await getUpload(id);
  if (!u) return;
  const list = J(u.candidates, []);
  const kept = list.filter((c) => c.keep && c.paragraphs?.length);
  const publicToAll = u.visibility === 'public';
  await setUpload(id, { status: 'publishing' });
  for (const c of kept) {
    if (c.savedId || c.failed) continue;
    if (Date.now() > deadline) { await setUpload(id, { candidates: list }); return dispatch({ type: 'upload-publish', id }); }
    const done = kept.filter((k) => k.savedId).length;
    await setUpload(id, { progress: `Marking ${done + 1} of ${kept.length}: ${c.title.slice(0, 60)}` });
    try {
      const e = await enrich({ title: c.title, paragraphs: c.paragraphs, typeHint: c.type || 'news', source: u.paper_name });
      if (c.type) e.type = c.type;
      const raw = { source: u.paper_code, sourceName: u.paper_name, url: `upload://${u.id}/${c.id}`, title: c.title, paragraphs: c.paragraphs, author: c.author, dateline: c.dateline, page: c.page };
      c.savedId = await save(raw, e, { edition: u.edition, position: await nextPosition(u.edition), ownerId: publicToAll ? null : u.user_id, uploadId: u.id });
      c.relevance = e.relevance;
    } catch (err) {
      console.warn('upload publish failed for', c.title, err.message);
      c.failed = err.message.slice(0, 200);
    }
    await setUpload(id, { candidates: list });
  }
  const saved = kept.filter((c) => c.savedId);
  if (publicToAll && saved.length) await markDoNotMiss(u.edition, [...saved].sort((a, b) => b.relevance - a.relevance).map((c) => c.savedId), DO_NOT_MISS_COUNT);
  u = await getUpload(id);
  await setUpload(id, {
    status: 'done', published: saved.length, candidates: list,
    progress: `Added ${saved.length} report${saved.length === 1 ? '' : 's'} to ${u.edition}.`, error: saved.length ? null : 'Nothing was added. Check that the kept pieces have text.',
  });
}
