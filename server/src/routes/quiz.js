import crypto from 'node:crypto';
import { q, one, run, J, istToday, visible } from '../db.js';
import { authRequired, wrap } from '../auth.js';

export const MARK_RIGHT = 2, MARK_WRONG = 0.66;
const BANK = { quiz: 'quiz_questions', pyq: 'pyqs' };

export const publicQ = (bank) => (x) => x && ({ bank, id: x.id, question: x.question, options: J(x.options, []), subject: x.subject, year: x.year, topic: x.topic, qtype: x.qtype, sample: !!x.sample, article_id: x.article_id });
export const getQ = (bank, id) => (BANK[bank] && Number.isInteger(Number(id)) ? one(`SELECT * FROM ${BANK[bank]} WHERE id=?`, [Number(id)]) : null);
const seeded = (seed) => { let h = crypto.createHash('md5').update(String(seed)).digest().readUInt32LE(0); return () => ((h = (h * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
const shuffle = (arr, rnd = Math.random) => arr.map((v) => [v, rnd()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
const IST_DAY = (col) => `to_char(${col} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`;

export async function grade(items) {
  let correct = 0, wrong = 0;
  const results = [];
  for (const { bank, id, choice } of items) {
    const x = await getQ(bank, id);
    if (!x) continue;
    const ok = choice === x.answer;
    if (choice == null || choice < 0) { /* left blank */ } else if (ok) correct++; else wrong++;
    results.push({ bank, id, choice, answer: x.answer, correct: ok, explanation: x.explanation, question: x.question, options: J(x.options, []), subject: x.subject, article_id: x.article_id });
  }
  return { correct, wrong, total: results.length, score: +(correct * MARK_RIGHT - wrong * MARK_WRONG).toFixed(2), results };
}

async function recordPyq(userId, id, choice) {
  const x = await getQ('pyq', id); if (!x) return;
  await run(`INSERT INTO pyq_progress (user_id, pyq_id, chosen, correct) VALUES (?,?,?,?)
    ON CONFLICT (user_id, pyq_id) DO UPDATE SET chosen=EXCLUDED.chosen, correct=EXCLUDED.correct, updated_at=now()`, [userId, x.id, choice, choice === x.answer ? 1 : 0]);
}

// ---- Sunday mock: 25 questions from Mon-Sat, 8am-5pm IST, 30 min, results at 7pm
export function quizathonWindow(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60000);
  const dow = ist.getUTCDay();
  const sunday = new Date(ist); sunday.setUTCDate(ist.getUTCDate() + ((7 - dow) % 7));
  const day = sunday.toISOString().slice(0, 10);
  const at = (h) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00+05:30`);
  const mon = new Date(sunday); mon.setUTCDate(sunday.getUTCDate() - 6);
  const always = process.env.QUIZATHON_ALWAYS_OPEN === '1';
  return { day, from: mon.toISOString().slice(0, 10), to: new Date(sunday.getTime() - 864e5).toISOString().slice(0, 10), opens: at(8), closes: at(17), results: at(19), open: always || (now >= at(8) && now < at(17)), resultsOut: always || now >= at(19) };
}
const NAME = "COALESCE(u.name, 'Guest ' || u.id::text)";

export function routes(app) {
  app.get('/api/quiz/daily/:date?', wrap(async (req, res) => {
    const VQ = `(qq.article_id IS NULL OR EXISTS (SELECT 1 FROM articles a WHERE a.id=qq.article_id AND ${visible('a.', req.user)}))`;
    const edition = req.params.date || (await one(`SELECT MAX(edition) AS e FROM quiz_questions qq WHERE ${VQ}`)).e;
    const n = Math.min(Number(req.query.n || 10), 25);
    const rows = await q(`SELECT qq.* FROM quiz_questions qq WHERE qq.edition=? AND ${VQ} ORDER BY qq.id`, [edition]);
    res.json({ edition, questions: shuffle(rows, seeded(edition)).slice(0, n).map(publicQ('quiz')) });
  }));

  // Instant feedback (practice mode, previous papers, live quiz)
  app.post('/api/quiz/check', wrap(async (req, res) => {
    const { bank, id, choice } = req.body || {};
    const x = await getQ(bank, id);
    if (!x) return res.status(404).end();
    if (bank === 'pyq' && req.user && choice >= 0) await recordPyq(req.user.id, id, choice);
    const art = x.article_id ? await one('SELECT slug, title FROM articles WHERE id=?', [x.article_id]) : null;
    res.json({ correct: choice === x.answer, answer: x.answer, explanation: x.explanation, article: art });
  }));

  app.post('/api/quiz/submit', wrap(async (req, res) => {
    const { kind = 'daily', ref = null, answers = [], seconds = null } = req.body || {};
    if (kind === 'quizathon') {
      const w = quizathonWindow();
      if (!w.open) return res.status(400).json({ error: 'The Sunday mock is closed right now.' });
      if (req.user && await one("SELECT 1 AS x FROM attempts WHERE user_id=? AND kind='quizathon' AND ref=? AND score IS NOT NULL", [req.user.id, w.day])) return res.status(400).json({ error: 'You have already taken this week’s mock.' });
    }
    const g = await grade(answers);
    if (req.user) {
      for (const a of answers) if (a.bank === 'pyq' && a.choice != null && a.choice >= 0) await recordPyq(req.user.id, a.id, a.choice);
      await run('INSERT INTO attempts (user_id, kind, ref, score, correct, wrong, total, seconds, details) VALUES (?,?,?,?,?,?,?,?,?)',
        [req.user.id, kind, ref == null ? null : String(ref), g.score, g.correct, g.wrong, g.total, Number.isFinite(seconds) ? Math.round(seconds) : null, answers]);
    }
    for (const r of g.results) r.article = r.article_id ? await one('SELECT slug, title FROM articles WHERE id=?', [r.article_id]) : null;
    if (kind === 'quizathon') return res.json({ saved: true, ...(quizathonWindow().resultsOut ? g : { score: null, results: [] }) });
    res.json(g);
  }));

  // ---- Previous papers
  app.get('/api/pyq/meta', wrap(async (req, res) => {
    const years = await q('SELECT year, COUNT(*)::int AS n FROM pyqs GROUP BY year ORDER BY year DESC');
    const subjects = await q('SELECT subject, COUNT(*)::int AS n FROM pyqs GROUP BY subject ORDER BY n DESC');
    const total = (await one('SELECT COUNT(*)::int AS n FROM pyqs')).n;
    const tricky = (await one("SELECT COUNT(*)::int AS n FROM pyqs WHERE qtype<>'direct'")).n;
    const sample = (await one('SELECT COUNT(*)::int AS n FROM pyqs WHERE sample=1')).n;
    let me = null;
    if (req.user) {
      const u = req.user.id;
      const p = await one('SELECT COUNT(chosen)::int AS answered, COALESCE(SUM(correct),0)::int AS right_, COALESCE(SUM(bookmarked),0)::int AS bm FROM pyq_progress WHERE user_id=?', [u]);
      const bySub = (await q('SELECT x.subject, COUNT(*)::int AS n, COALESCE(SUM(p.correct),0)::int AS r FROM pyq_progress p JOIN pyqs x ON x.id=p.pyq_id WHERE p.user_id=? AND p.chosen IS NOT NULL GROUP BY x.subject', [u]))
        .map((s) => ({ ...s, pct: s.r / s.n })).sort((a, b) => b.pct - a.pct);
      const byYear = Object.fromEntries((await q('SELECT x.year, COUNT(*)::int AS n FROM pyq_progress p JOIN pyqs x ON x.id=p.pyq_id WHERE p.user_id=? AND p.chosen IS NOT NULL GROUP BY x.year', [u])).map((r) => [r.year, r.n]));
      const days = new Set((await q(`SELECT DISTINCT ${IST_DAY('updated_at')} AS d FROM pyq_progress WHERE user_id=? AND chosen IS NOT NULL`, [u])).map((r) => r.d));
      let streak = 0, d = new Date(); if (!days.has(istToday(d))) d = new Date(d - 864e5);
      while (days.has(istToday(d))) { streak++; d = new Date(d - 864e5); }
      me = { answered: p.answered, right: p.right_, bookmarked: p.bm, streak, strongest: bySub[0]?.subject || null, weakest: bySub.length > 1 ? bySub[bySub.length - 1].subject : null, byYear };
    }
    res.json({ total, papers: years.length, subjects, years, tricky, sample, me });
  }));

  app.get('/api/pyq/qotd', wrap(async (_req, res) => {
    const ids = await q('SELECT id FROM pyqs ORDER BY id');
    if (!ids.length) return res.json(null);
    const x = await getQ('pyq', ids[Math.floor(seeded(istToday())() * ids.length)].id);
    res.json({ date: istToday(), ...publicQ('pyq')(x) });
  }));

  app.get('/api/pyq/questions', wrap(async (req, res) => {
    const { year, subject, mode = 'all', n = 10, qtype } = req.query;
    const where = [], args = [];
    let join = '';
    if (mode === 'mistakes' || mode === 'bookmarks') {
      if (!req.user) return res.json([]);
      join = 'JOIN pyq_progress p ON p.pyq_id=x.id AND p.user_id=?'; args.push(req.user.id);
      where.push(mode === 'mistakes' ? 'p.correct=0 AND p.chosen IS NOT NULL' : 'p.bookmarked=1');
    }
    if (year) { where.push('x.year=?'); args.push(Number(year)); }
    if (subject) { where.push('x.subject=?'); args.push(subject); }
    if (qtype) where.push("x.qtype<>'direct'");
    const rows = await q(`SELECT x.* FROM pyqs x ${join} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${year ? 'x.id' : 'random()'} LIMIT ?`, [...args, Number(year ? 500 : n) || 10]);
    const prog = req.user ? Object.fromEntries((await q('SELECT * FROM pyq_progress WHERE user_id=?', [req.user.id])).map((p) => [p.pyq_id, p])) : {};
    res.json(rows.map((x) => ({ ...publicQ('pyq')(x), bookmarked: !!prog[x.id]?.bookmarked, previous: prog[x.id]?.chosen ?? null })));
  }));

  app.post('/api/pyq/:id/bookmark', authRequired, wrap(async (req, res) => {
    const cur = await one('SELECT bookmarked FROM pyq_progress WHERE user_id=? AND pyq_id=?', [req.user.id, req.params.id]);
    const v = cur?.bookmarked ? 0 : 1;
    await run('INSERT INTO pyq_progress (user_id, pyq_id, bookmarked) VALUES (?,?,?) ON CONFLICT (user_id, pyq_id) DO UPDATE SET bookmarked=EXCLUDED.bookmarked', [req.user.id, req.params.id, v]);
    res.json({ bookmarked: !!v });
  }));

  // ---- Challenges: friends take the same questions whenever they like
  app.post('/api/challenges', authRequired, wrap(async (req, res) => {
    const { items, title } = req.body || {};
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Finish a quiz first, then send it as a challenge.' });
    const id = crypto.randomBytes(5).toString('hex');
    await run('INSERT INTO challenges (id, owner_id, title, question_ids) VALUES (?,?,?,?)', [id, req.user.id, String(title || 'Beat my score').slice(0, 80), items.slice(0, 50).map(({ bank, id: qid }) => ({ bank, id: qid }))]);
    res.json({ id });
  }));
  app.get('/api/challenges/:id', wrap(async (req, res) => {
    const c = await one('SELECT * FROM challenges WHERE id=?', [req.params.id]);
    if (!c) return res.status(404).json({ error: 'This challenge link does not exist.' });
    const qs = [];
    for (const { bank, id } of J(c.question_ids, [])) { const x = await getQ(bank, id); if (x) qs.push(publicQ(bank)(x)); }
    const board = await q(`SELECT ${NAME} AS name, a.score, a.correct, a.seconds FROM attempts a JOIN users u ON u.id=a.user_id
      WHERE a.kind='challenge' AND a.ref=? ORDER BY a.score DESC, a.seconds`, [c.id]);
    res.json({ id: c.id, title: c.title, questions: qs, board });
  }));

  // ---- Study groups with their own scoreboard
  app.post('/api/groups', authRequired, wrap(async (req, res) => {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const g = await one('INSERT INTO study_groups (name, code, owner_id) VALUES (?,?,?) RETURNING id', [String(req.body?.name || 'My group').slice(0, 60), code, req.user.id]);
    await run('INSERT INTO group_members (group_id, user_id) VALUES (?,?) ON CONFLICT DO NOTHING', [g.id, req.user.id]);
    res.json({ id: g.id, code });
  }));
  app.post('/api/groups/join', authRequired, wrap(async (req, res) => {
    const g = await one('SELECT * FROM study_groups WHERE code=?', [String(req.body?.code || '').toUpperCase().trim()]);
    if (!g) return res.status(404).json({ error: 'No group has that code. Check it with the person who made the group.' });
    if ((await one('SELECT COUNT(*)::int AS n FROM group_members WHERE group_id=?', [g.id])).n >= 50) return res.status(400).json({ error: 'That group already has 50 members.' });
    await run('INSERT INTO group_members (group_id, user_id) VALUES (?,?) ON CONFLICT DO NOTHING', [g.id, req.user.id]);
    res.json({ id: g.id });
  }));
  app.get('/api/groups', authRequired, wrap(async (req, res) => {
    const groups = await q('SELECT g.* FROM study_groups g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=?', [req.user.id]);
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const latest = (await one('SELECT MAX(edition) AS e FROM quiz_questions')).e;
    const out = [];
    for (const g of groups) {
      const board = await q(`SELECT ${NAME} AS name, u.id,
          ROUND(COALESCE(SUM(CASE WHEN a.kind='daily' AND a.ref=? THEN a.score ELSE 0 END),0)::numeric, 2)::float8 AS today,
          ROUND(COALESCE(SUM(CASE WHEN a.created_at>=?::timestamptz THEN a.score ELSE 0 END),0)::numeric, 2)::float8 AS week,
          ROUND(COALESCE(SUM(CASE WHEN a.kind='quizathon' THEN a.score ELSE 0 END),0)::numeric, 2)::float8 AS quizathon,
          COALESCE(SUM(CASE WHEN a.kind='pyq' THEN a.correct ELSE 0 END),0)::int AS pyq
        FROM group_members m JOIN users u ON u.id=m.user_id LEFT JOIN attempts a ON a.user_id=u.id
        WHERE m.group_id=? GROUP BY u.id ORDER BY week DESC`, [latest, weekAgo, g.id]);
      out.push({ ...g, board });
    }
    res.json(out);
  }));

  // ---- Sunday mock
  app.get('/api/quizathon', wrap(async (req, res) => {
    const w = quizathonWindow();
    const mine = req.user ? await one("SELECT score, correct, wrong, seconds FROM attempts WHERE user_id=? AND kind='quizathon' AND ref=?", [req.user.id, w.day]) : null;
    const ranks = w.resultsOut ? await q(`SELECT ${NAME} AS name, a.score, a.seconds FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.kind='quizathon' AND a.ref=? ORDER BY a.score DESC, a.seconds LIMIT 100`, [w.day]) : null;
    res.json({ ...w, attempted: !!mine, mine: w.resultsOut ? mine : null, ranks });
  }));
  app.get('/api/quizathon/paper', authRequired, wrap(async (req, res) => {
    const w = quizathonWindow();
    if (!w.open) return res.status(400).json({ error: 'The Sunday mock is closed right now.' });
    let rows = await q('SELECT qq.* FROM quiz_questions qq LEFT JOIN articles a ON a.id=qq.article_id WHERE qq.edition BETWEEN ? AND ? AND a.owner_id IS NULL', [w.from, w.to]);
    if (rows.length < 25) rows = await q('SELECT qq.* FROM quiz_questions qq LEFT JOIN articles a ON a.id=qq.article_id WHERE a.owner_id IS NULL ORDER BY qq.edition DESC LIMIT 60');
    res.json({ day: w.day, minutes: 30, questions: shuffle(rows, seeded(w.day)).slice(0, 25).map(publicQ('quiz')) });
  }));
}
