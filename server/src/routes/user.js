import { q, one, run, istToday } from '../db.js';
import { authRequired, wrap } from '../auth.js';
import { card } from './content.js';

const art = (slug) => one('SELECT * FROM articles WHERE slug=?', [slug]);
export const MAX_HIGHLIGHTS = 8;

const IST_DAY = (col) => `to_char(${col} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`;

async function streak(userId) {
  const rows = await q(`SELECT day FROM reads WHERE user_id=? UNION SELECT ${IST_DAY('created_at')} FROM attempts WHERE user_id=? UNION SELECT ${IST_DAY('created_at')} FROM answers WHERE user_id=?`, [userId, userId, userId]);
  const days = new Set(rows.map((r) => r.day));
  let n = 0, d = new Date();
  if (!days.has(istToday(d))) d = new Date(d.getTime() - 864e5); // today not done yet: count from yesterday
  while (days.has(istToday(d))) { n++; d = new Date(d.getTime() - 864e5); }
  return n;
}

export function routes(app) {
  app.get('/api/me/summary', authRequired, wrap(async (req, res) => {
    const u = req.user.id;
    res.json({
      streak: await streak(u),
      readToday: (await one('SELECT COUNT(*)::int AS n FROM reads WHERE user_id=? AND day=?', [u, istToday()])).n,
      readSlugs: (await q('SELECT a.slug FROM reads r JOIN articles a ON a.id=r.article_id WHERE r.user_id=?', [u])).map((r) => r.slug),
      bookmarks: (await q('SELECT a.slug FROM bookmarks b JOIN articles a ON a.id=b.article_id WHERE b.user_id=?', [u])).map((r) => r.slug),
    });
  }));

  app.post('/api/articles/:slug/bookmark', authRequired, wrap(async (req, res) => {
    const a = await art(req.params.slug); if (!a) return res.status(404).end();
    const had = (await run('DELETE FROM bookmarks WHERE user_id=? AND article_id=?', [req.user.id, a.id])).rowCount;
    if (!had) await run('INSERT INTO bookmarks (user_id, article_id) VALUES (?,?) ON CONFLICT DO NOTHING', [req.user.id, a.id]);
    res.json({ bookmarked: !had });
  }));

  app.post('/api/articles/:slug/highlights', authRequired, wrap(async (req, res) => {
    const a = await art(req.params.slug); if (!a) return res.status(404).end();
    const n = (await one('SELECT COUNT(*)::int AS n FROM highlights WHERE user_id=? AND article_id=?', [req.user.id, a.id])).n;
    if (n >= MAX_HIGHLIGHTS) return res.status(400).json({ error: 'You have used all 8 marks on this report. Remove one to add another.' });
    const { text, para, note, purpose } = req.body || {};
    if (!text?.trim()) return res.status(400).json({ error: 'Select some words to mark.' });
    res.json(await one('INSERT INTO highlights (user_id, article_id, text, para, note, purpose) VALUES (?,?,?,?,?,?) RETURNING *', [req.user.id, a.id, text.trim(), Number.isInteger(para) ? para : null, note || null, purpose || null]));
  }));
  app.patch('/api/highlights/:id', authRequired, wrap(async (req, res) => {
    const { note, purpose } = req.body || {};
    res.json(await one('UPDATE highlights SET note=COALESCE(?, note), purpose=COALESCE(?, purpose) WHERE id=? AND user_id=? RETURNING *', [note ?? null, purpose ?? null, req.params.id, req.user.id]));
  }));
  app.delete('/api/highlights/:id', authRequired, wrap(async (req, res) => {
    await run('DELETE FROM highlights WHERE id=? AND user_id=?', [req.params.id, req.user.id]); res.json({ ok: true });
  }));

  // Notes: origin "inshort" saves one line (toggle); origin "notebook" is the single free-form note of a report.
  app.post('/api/articles/:slug/notes', authRequired, wrap(async (req, res) => {
    const a = await art(req.params.slug); if (!a) return res.status(404).end();
    const { origin = 'notebook', text = '', kind = null, drawing = null } = req.body || {};
    if (origin === 'inshort') {
      const ex = await one("SELECT id FROM notes WHERE user_id=? AND article_id=? AND origin='inshort' AND text=?", [req.user.id, a.id, text]);
      if (ex) { await run('DELETE FROM notes WHERE id=?', [ex.id]); return res.json({ removed: true, id: ex.id }); }
      return res.json(await one("INSERT INTO notes (user_id, article_id, origin, text, kind) VALUES (?,?,'inshort',?,?) RETURNING *", [req.user.id, a.id, text, kind]));
    }
    const ex = await one("SELECT id FROM notes WHERE user_id=? AND article_id=? AND origin='notebook'", [req.user.id, a.id]);
    if (ex) return res.json(await one('UPDATE notes SET text=?, kind=?, drawing=?, updated_at=now() WHERE id=? RETURNING *', [text, kind, drawing, ex.id]));
    res.json(await one("INSERT INTO notes (user_id, article_id, origin, text, kind, drawing) VALUES (?,?,'notebook',?,?,?) RETURNING *", [req.user.id, a.id, text, kind, drawing]));
  }));
  app.delete('/api/notes/:id', authRequired, wrap(async (req, res) => {
    await run('DELETE FROM notes WHERE id=? AND user_id=?', [req.params.id, req.user.id]); res.json({ ok: true });
  }));

  app.get('/api/me/notes', authRequired, wrap(async (req, res) => {
    res.json(await q(`SELECT n.*, a.slug, a.title, a.gs_paper, a.subject, a.edition, a.source, a.source_name FROM notes n JOIN articles a ON a.id=n.article_id
      WHERE n.user_id=? ORDER BY a.gs_paper, a.subject, a.edition DESC, n.id`, [req.user.id]));
  }));

  app.get('/api/me/kept', authRequired, wrap(async (req, res) => {
    const u = req.user.id;
    const reports = (await q('SELECT a.*, b.created_at AS kept_at FROM bookmarks b JOIN articles a ON a.id=b.article_id WHERE b.user_id=? ORDER BY b.created_at DESC', [u]))
      .map((a) => ({ ...card(a), keptAt: a.kept_at }));
    const highlights = await q('SELECT h.*, a.slug, a.title, a.source, a.source_name, a.edition, a.gs_paper, a.subject FROM highlights h JOIN articles a ON a.id=h.article_id WHERE h.user_id=? ORDER BY h.id DESC', [u]);
    res.json({ reports, highlights, highlightedReports: new Set(highlights.map((h) => h.slug)).size });
  }));
}
