// Upload a newspaper. The browser does the heavy reading where it can (PDF text, OCR of photos,
// .txt/.html) and sends the pieces it found. Files that need the server's AI (scans, photos with an
// AI key) are sent one page at a time, stored, and read by a background job.
import { q, one, run, J, istToday } from '../db.js';
import { authRequired, isAdmin, wrap } from '../auth.js';
import { putFile, getFile, listFiles, deletePrefix } from '../storage.js';
import { dispatch } from '../jobs.js';
import { getUpload, setUpload, paperCode, toCandidates, fileKey } from '../upload/jobs.js';

export { paperCode };
const MAX_FILES = 60;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const view = (u) => u && ({
  id: u.id, filename: u.filename, pages: u.pages, paperCode: u.paper_code, paperName: u.paper_name, edition: u.edition,
  visibility: u.visibility, method: u.method, status: u.status, progress: u.progress, error: u.error,
  candidates: J(u.candidates, []).map(({ savedId, relevance, failed, ...c }) => c), published: u.published, createdAt: u.created_at,
});

async function mine(req, res) {
  const u = await getUpload(Number(req.params.id) || 0);
  if (!u || u.user_id !== req.user.id) { res.status(404).json({ error: 'That upload does not exist.' }); return null; }
  return u;
}

export function routes(app) {
  app.get('/api/uploads', authRequired, wrap(async (req, res) => {
    const rows = await q('SELECT * FROM uploads WHERE user_id=? ORDER BY id DESC LIMIT 50', [req.user.id]);
    res.json(rows.map((u) => ({ ...view(u), candidates: undefined, count: J(u.candidates, []).length })));
  }));

  // Start an upload. With `candidates` the browser has already split the paper; otherwise `files` (a count)
  // pages follow through POST /api/uploads/:id/files, then POST /api/uploads/:id/read.
  app.post('/api/uploads', authRequired, wrap(async (req, res) => {
    const b = req.body || {};
    const name = String(b.paperName || '').trim().slice(0, 80) || 'Uploaded paper';
    const edition = DATE.test(b.edition || '') ? b.edition : istToday();
    const vis = b.visibility === 'public' && await isAdmin(req.user) ? 'public' : 'private';
    const code = String(b.paperCode || paperCode(name)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || paperCode(name);
    const given = Array.isArray(b.candidates) ? toCandidates(b.candidates.slice(0, 400)) : null;
    if (!given && !(b.files > 0)) return res.status(400).json({ error: 'Choose a PDF, page photos, a .txt or an .html file.' });
    if (b.files > MAX_FILES) return res.status(400).json({ error: `Send at most ${MAX_FILES} pages at a time.` });
    // "Add straight away": pieces the browser already found go into the edition now; pages for the AI reader are added once read
    const addNow = Boolean(b.autoPublish && given?.some((c) => c.keep));
    const status = given ? (addNow ? 'publishing' : 'review') : 'uploading';
    const progress = given ? (addNow ? `Found ${given.length} pieces. Adding the ${given.filter((c) => c.keep).length} that look like reports.` : `Found ${given.length} pieces. Check them, then add them to the edition.`) : 'Sending pages';
    const u = await one(`INSERT INTO uploads (user_id, filename, pages, paper_code, paper_name, edition, visibility, method, status, progress, candidates, auto_publish)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`, [
      req.user.id, String(b.filename || '').slice(0, 400), Number(b.pages) || null, code, name, edition, vis, String(b.method || (given ? 'browser' : 'ai')).slice(0, 20),
      status, progress, given || [], b.autoPublish ? 1 : 0]);
    if (addNow) await dispatch({ type: 'upload-publish', id: u.id });
    res.json(view(u));
  }));

  // One file (a page photo or one PDF page) as base64. Keep each request under ~5 MB.
  app.post('/api/uploads/:id/files', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    if (u.status !== 'uploading') return res.status(400).json({ error: 'This upload is no longer taking files.' });
    const { n, name = 'page', mime = '', b64 } = req.body || {};
    if (!b64 || !Number.isInteger(n) || n < 1 || n > MAX_FILES) return res.status(400).json({ error: 'That page did not arrive. Try again.' });
    await putFile(fileKey(u.id, n, name), Buffer.from(b64, 'base64'), { name: String(name), mime: String(mime) });
    res.json({ ok: true });
  }));

  // Stored pages, for reading in the browser when the server has no AI key (photos from Telegram).
  app.get('/api/uploads/:id/files', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    res.json((await listFiles(`uploads/${u.id}/`)).map((k, i) => ({ n: i + 1, name: k.split('/').pop().replace(/^\d+-/, '') })));
  }));
  app.get('/api/uploads/:id/files/:n', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    const key = (await listFiles(`uploads/${u.id}/`))[Number(req.params.n) - 1];
    const f = key && await getFile(key);
    if (!f) return res.status(404).json({ error: 'That page is no longer stored.' });
    res.json({ name: f.meta.name || key.split('/').pop(), mime: f.meta.mime || 'image/jpeg', b64: f.data.toString('base64') });
  }));

  app.post('/api/uploads/:id/read', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    if (!['uploading', 'error'].includes(u.status)) return res.status(400).json({ error: 'This upload is already being read.' });
    await setUpload(u.id, { status: 'queued', progress: 'Waiting to be read', error: null });
    await dispatch({ type: 'upload-read', id: u.id, method: ['ai', 'text'].includes(req.body?.method) ? req.body.method : 'auto' });
    res.json(view(await getUpload(u.id)));
  }));

  app.get('/api/uploads/:id', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    const out = view(u);
    if (u.status === 'done') out.reports = await q('SELECT slug, title, edition FROM articles WHERE upload_id=? ORDER BY position', [u.id]);
    res.json(out);
  }));

  // Save the reviewed list: keep / title / text / merges are done in the browser and sent back whole.
  // An upload that needed reading in the browser (needs-ocr) also arrives here with its pieces.
  app.put('/api/uploads/:id/candidates', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    if (!['review', 'needs-ocr'].includes(u.status)) return res.status(400).json({ error: 'This upload is not waiting for a check.' });
    const patch = { candidates: toCandidates((req.body?.candidates || []).slice(0, 400)), status: 'review' };
    if (u.status === 'needs-ocr') { patch.method = 'ocr'; patch.progress = `Found ${patch.candidates.length} pieces. Check them, then add them to the edition.`; }
    if (DATE.test(req.body?.edition || '')) patch.edition = req.body.edition;
    if (req.body?.paperName?.trim()) { patch.paper_name = req.body.paperName.trim().slice(0, 80); patch.paper_code = paperCode(patch.paper_name); }
    await setUpload(u.id, patch);
    res.json(view(await getUpload(u.id)));
  }));

  app.post('/api/uploads/:id/publish', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    if (u.status !== 'review') return res.status(400).json({ error: 'This upload is not waiting for a check.' });
    if (!J(u.candidates, []).some((c) => c.keep)) return res.status(400).json({ error: 'Tick at least one report to keep.' });
    if (u.visibility === 'public' && !(await isAdmin(req.user))) await setUpload(u.id, { visibility: 'private' });
    await setUpload(u.id, { status: 'publishing', progress: 'Waiting to start' });
    await dispatch({ type: 'upload-publish', id: u.id });
    res.json(view(await getUpload(u.id)));
  }));

  app.delete('/api/uploads/:id', authRequired, wrap(async (req, res) => {
    const u = await mine(req, res); if (!u) return;
    if (req.query.reports === '1') await run('DELETE FROM articles WHERE upload_id=?', [u.id]);
    await deletePrefix(`uploads/${u.id}/`);
    await run('DELETE FROM uploads WHERE id=?', [u.id]);
    res.json({ ok: true });
  }));
}
