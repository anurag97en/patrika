// Prelims hub, Mains hub and answer writing.
import { q, one, run, J, visible } from '../db.js';
import { authRequired, wrap } from '../auth.js';
import { IN_NEWS_KINDS } from '../taxonomy.js';
import { card } from './content.js';
import { canReadHandwriting, wordLimit } from '../exam/evaluate.js';
import { markAnswer } from '../exam/answer-job.js';
import { putFile } from '../storage.js';
import { dispatch } from '../jobs.js';

const latest = async (req) => (await one(`SELECT MAX(edition) AS e FROM articles WHERE ${visible('', req.user)}`)).e;
const answerView = (a) => a && ({ id: a.id, question: a.question, marks: a.marks, text: a.text, source: a.source, seconds: a.seconds, status: a.status, error: a.error, score: a.score, max: a.max_score, feedback: J(a.feedback, {}), by: a.evaluated_by, createdAt: a.created_at, slug: a.slug || null, title: a.title || null });
const ANSWER = 'SELECT x.*, a.slug, a.title FROM answers x LEFT JOIN articles a ON a.id=x.article_id';

export function routes(app) {
  app.get('/api/prelims/:date?', wrap(async (req, res) => {
    const edition = req.params.date || await latest(req);
    const V = visible('a.', req.user);
    const items = await q(`SELECT n.kind, n.name, n.note, a.slug, a.title, a.source, a.source_name FROM in_news n JOIN articles a ON a.id=n.article_id WHERE n.edition=? AND ${V} ORDER BY a.rel_prelims DESC, a.position`, [edition]);
    const groups = Object.entries(IN_NEWS_KINDS).map(([kind, label]) => ({ kind, label, items: items.filter((i) => i.kind === kind) })).filter((g) => g.items.length);
    const arts = await q(`SELECT a.* FROM articles a WHERE a.edition=? AND ${V} ORDER BY a.rel_prelims DESC, a.position`, [edition]);
    const facts = arts.flatMap((a) => (J(a.prelims, {}).facts || []).map((text) => ({ text, slug: a.slug, title: a.short_title || a.title })));
    const quiz = (await one(`SELECT COUNT(*)::int AS n FROM quiz_questions qq JOIN articles a ON a.id=qq.article_id WHERE qq.edition=? AND ${V}`, [edition])).n;
    res.json({ edition, groups, facts, reports: arts.slice(0, 12).map(card), quiz, kinds: IN_NEWS_KINDS });
  }));

  // "In the news" archive across editions
  app.get('/api/prelims-index', wrap(async (req, res) => {
    const { kind, q: text } = req.query;
    const where = [visible('a.', req.user)], args = [];
    if (kind && IN_NEWS_KINDS[kind]) { where.push('n.kind=?'); args.push(kind); }
    if (text) { where.push('(n.name ILIKE ? OR n.note ILIKE ?)'); args.push(`%${text}%`, `%${text}%`); }
    const rows = await q(`SELECT n.kind, n.name, n.note, n.edition, a.slug, a.title FROM in_news n JOIN articles a ON a.id=n.article_id WHERE ${where.join(' AND ')} ORDER BY n.edition DESC, n.id LIMIT 400`, args);
    const counts = Object.fromEntries((await q(`SELECT n.kind, COUNT(*)::int AS c FROM in_news n JOIN articles a ON a.id=n.article_id WHERE ${visible('a.', req.user)} GROUP BY n.kind`)).map((r) => [r.kind, r.c]));
    res.json({ kinds: IN_NEWS_KINDS, counts, items: rows });
  }));

  app.get('/api/mains/:date?', wrap(async (req, res) => {
    const edition = req.params.date || await latest(req);
    const arts = await q(`SELECT * FROM articles WHERE edition=? AND ${visible('', req.user)} ORDER BY rel_mains DESC, position`, [edition]);
    const issues = [];
    for (const a of arts.filter((x) => x.rel_mains >= 5 || x.mains)) {
      const ml = J(a.mains_link);
      issues.push({ ...card(a), mainsAngle: J(a.mains_angle, {}), pyq: ml ? await one('SELECT * FROM mains_pyqs WHERE id=?', [ml.pyq_id]) : null });
    }
    const top = issues[0] || (arts[0] && { ...card(arts[0]), mainsAngle: J(arts[0].mains_angle, {}) });
    const mine = req.user ? (await q(`${ANSWER} WHERE x.user_id=? ORDER BY x.id DESC LIMIT 8`, [req.user.id])).map(answerView) : [];
    res.json({ edition, issues, daily: top ? { slug: top.slug, title: top.title, question: top.mainsAngle.question, marks: top.mainsAngle.marks || 10, gs: top.gs, subject: top.subject } : null, mine, handwriting: canReadHandwriting() });
  }));

  // Typed: { question, marks, text, slug, seconds }. Handwritten: the same with photos: [{ b64, mime }] (compressed in the browser).
  // Without an AI key the answer is marked at once; with one it is marked in the background and the page polls GET /api/answers/:id.
  app.post('/api/answers', authRequired, wrap(async (req, res) => {
    const { question, marks = 10, text = '', slug, seconds, photos } = req.body || {};
    const isPhoto = Array.isArray(photos) && photos.length > 0;
    if (!question?.trim()) return res.status(400).json({ error: 'Add the question you are answering.' });
    if (isPhoto && !canReadHandwriting()) return res.status(400).json({ error: 'Reading a handwritten answer needs an AI key on the server. Type your answer instead.' });
    if (isPhoto && photos.length > 8) return res.status(400).json({ error: 'Send at most 8 pages.' });
    if (!isPhoto && (String(text).trim().match(/\S+/g) || []).length < 20) return res.status(400).json({ error: 'Write at least 20 words before asking for a review.' });
    const m = [10, 15].includes(Number(marks)) ? Number(marks) : 10;
    const art = slug ? await one('SELECT id FROM articles WHERE slug=?', [slug]) : null;
    const a = await one(`INSERT INTO answers (user_id, article_id, question, marks, text, source, images, seconds, status) VALUES (?,?,?,?,?,?,?,?, 'queued') RETURNING *`,
      [req.user.id, art?.id || null, question.trim().slice(0, 1000), m, isPhoto ? '' : String(text).slice(0, 20000), isPhoto ? 'photo' : 'typed', isPhoto ? photos.length : 0, Number(seconds) || null]);
    if (isPhoto) for (const [i, p] of photos.entries()) await putFile(`answers/${a.id}/${i + 1}`, Buffer.from(String(p.b64 || ''), 'base64'), { mime: /^image\//.test(p.mime) ? p.mime : 'image/jpeg' });
    if (canReadHandwriting()) await dispatch({ type: 'answer', id: a.id });
    else await markAnswer(a);
    res.json(answerView(await one(`${ANSWER} WHERE x.id=?`, [a.id])));
  }));

  app.get('/api/answers', authRequired, wrap(async (req, res) => {
    res.json((await q(`${ANSWER} WHERE x.user_id=? ORDER BY x.id DESC LIMIT 100`, [req.user.id])).map(answerView));
  }));
  app.get('/api/answers/:id', authRequired, wrap(async (req, res) => {
    const a = await one(`${ANSWER} WHERE x.id=? AND x.user_id=?`, [Number(req.params.id) || 0, req.user.id]);
    if (!a) return res.status(404).json({ error: 'That answer does not exist.' });
    const model = a.article_id ? J((await one('SELECT mains_angle FROM articles WHERE id=?', [a.article_id]))?.mains_angle, null) : null;
    res.json({ ...answerView(a), model });
  }));
  app.post('/api/answers/:id/retry', authRequired, wrap(async (req, res) => {
    const a = await one("SELECT * FROM answers WHERE id=? AND user_id=? AND status='error'", [Number(req.params.id) || 0, req.user.id]);
    if (!a) return res.status(404).json({ error: 'There is nothing to retry.' });
    await run("UPDATE answers SET status='queued', error=NULL WHERE id=?", [a.id]);
    if (canReadHandwriting()) await dispatch({ type: 'answer', id: a.id }); else await markAnswer(a);
    res.json({ ok: true });
  }));
  app.delete('/api/answers/:id', authRequired, wrap(async (req, res) => {
    await run('DELETE FROM answers WHERE id=? AND user_id=?', [Number(req.params.id) || 0, req.user.id]); res.json({ ok: true });
  }));
  app.get('/api/answer-question', wrap(async (req, res) => {
    const a = req.query.slug ? await one(`SELECT * FROM articles WHERE slug=? AND ${visible('', req.user)}`, [req.query.slug]) : null;
    if (!a) return res.json(null);
    const m = J(a.mains_angle, {});
    res.json({ slug: a.slug, title: a.title, gs: a.gs_paper, subject: a.subject, question: m.question, marks: m.marks || 10, limit: wordLimit(m.marks || 10), model: m, handwriting: canReadHandwriting() });
  }));
}
