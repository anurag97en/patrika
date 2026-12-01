// Live quiz rooms ("With friends"). Netlify has no WebSockets, so every player polls GET /api/rooms/:code
// about once a second, and each poll moves the room along its timeline:
//   lobby → starting (3s) → question (N s, or until all have answered) → reveal (6s) → question … → done
import crypto from 'node:crypto';
import { q, one, run, tx, J } from '../db.js';
import { wrap } from '../auth.js';
import { MARK_RIGHT, MARK_WRONG } from './quiz.js';

const SECONDS = Number(process.env.PLAY_SECONDS || 30);
const REVEAL_MS = 6000, START_MS = 3000, ACTIVE_MS = 15000, MAX_PLAYERS = 50;
const pid = () => crypto.randomBytes(9).toString('base64url');
const clip = (s, n) => String(s || '').trim().slice(0, n);

async function advance(code) {
  return tx(async (t) => {
    const r = await t.one('SELECT *, now() AS now FROM rooms WHERE code=? FOR UPDATE', [code]);
    if (!r) return null;
    const now = new Date(r.now).getTime();
    const ends = r.phase_ends_at ? new Date(r.phase_ends_at).getTime() : 0;
    const qs = J(r.questions, []);
    const set = (phase, idx, ms) => t.run("UPDATE rooms SET phase=?, idx=?, phase_ends_at = now() + make_interval(secs => ?::float8) WHERE code=?", [phase, idx, (ms ?? 0) / 1000, code]);

    if (r.phase === 'starting' && now >= ends) await set('question', 0, SECONDS * 1000);
    else if (r.phase === 'question') {
      const active = (await t.one("SELECT COUNT(*)::int AS n FROM room_players WHERE room_code=? AND last_seen > now() - interval '15 seconds'", [code])).n;
      const answered = (await t.one('SELECT COUNT(*)::int AS n FROM room_answers WHERE room_code=? AND idx=?', [code, r.idx])).n;
      if (now >= ends || (active > 0 && answered >= active)) {
        const qn = qs[r.idx];
        for (const a of await t.q('SELECT * FROM room_answers WHERE room_code=? AND idx=?', [code, r.idx])) {
          const right = a.choice === qn.answer;
          await t.run('UPDATE room_players SET score = score + ?, correct = correct + ?, time_ms = time_ms + ? WHERE room_code=? AND player_id=?',
            [right ? MARK_RIGHT : a.choice == null || a.choice < 0 ? 0 : -MARK_WRONG, right ? 1 : 0, a.ms || 0, code, a.player_id]);
        }
        await set('reveal', r.idx, REVEAL_MS);
      }
    } else if (r.phase === 'reveal' && now >= ends) {
      if (r.idx + 1 >= qs.length) await t.run("UPDATE rooms SET phase='done', phase_ends_at=NULL WHERE code=?", [code]);
      else await set('question', r.idx + 1, SECONDS * 1000);
    }
    return t.one('SELECT *, now() AS now FROM rooms WHERE code=?', [code]);
  });
}

async function state(code, playerId) {
  const r = await advance(code);
  if (!r) return null;
  if (playerId) await run('UPDATE room_players SET last_seen=now() WHERE room_code=? AND player_id=?', [code, playerId]);
  const qs = J(r.questions, []);
  const players = (await q("SELECT player_id, name, score, correct, time_ms, last_seen > now() - interval '15 seconds' AS here FROM room_players WHERE room_code=? ORDER BY score DESC, time_ms, name", [code]))
    .map((p) => ({ id: p.player_id, name: p.name, score: +Number(p.score).toFixed(2), correct: p.correct, here: p.here, host: p.player_id === r.host_player }));
  const out = {
    code, phase: r.phase, index: r.idx, total: qs.length, seconds: r.seconds,
    endsAt: r.phase_ends_at ? new Date(r.phase_ends_at).getTime() : null, serverNow: new Date(r.now).getTime(),
    players, you: playerId || null, host: playerId === r.host_player,
  };
  if (['question', 'reveal'].includes(r.phase)) {
    const qn = qs[r.idx];
    const answers = await q('SELECT player_id, choice FROM room_answers WHERE room_code=? AND idx=?', [code, r.idx]);
    out.question = { question: qn.question, options: qn.options, year: qn.year, subject: qn.subject };
    out.answered = answers.length;
    out.yourChoice = answers.find((a) => a.player_id === playerId)?.choice ?? null;
    if (r.phase === 'reveal') out.reveal = { answer: qn.answer, explanation: qn.explanation, picks: Object.fromEntries(answers.map((a) => [a.player_id, a.choice])) };
  }
  return out;
}

async function addPlayer(code, name) {
  const id = pid();
  await run('INSERT INTO room_players (room_code, player_id, name) VALUES (?,?,?)', [code, id, clip(name, 24) || 'Player']);
  return id;
}

export function routes(app) {
  app.post('/api/rooms', wrap(async (req, res) => {
    const { name, subject, n = 10 } = req.body || {};
    const rows = await q(`SELECT id, question, options, answer, explanation, year, subject FROM pyqs ${subject ? 'WHERE subject=?' : ''} ORDER BY random() LIMIT ?`,
      subject ? [subject, Math.min(Number(n) || 10, 20)] : [Math.min(Number(n) || 10, 20)]);
    if (!rows.length) return res.status(400).json({ error: 'There are no questions in the bank yet.' });
    // drop rooms nobody has touched for a day
    await run("DELETE FROM rooms WHERE created_at < now() - interval '1 day'");
    let code;
    for (let i = 0; i < 5 && !code; i++) {
      const c = crypto.randomBytes(3).toString('hex').toUpperCase();
      if ((await run('INSERT INTO rooms (code, host_player, questions, seconds) VALUES (?,?,?,?) ON CONFLICT DO NOTHING', [c, 'pending', rows.map((r) => ({ ...r, options: J(r.options, []) })), SECONDS])).rowCount) code = c;
    }
    const player = await addPlayer(code, name);
    await run('UPDATE rooms SET host_player=? WHERE code=?', [player, code]);
    res.json({ code, player, total: rows.length });
  }));

  app.post('/api/rooms/:code/join', wrap(async (req, res) => {
    const code = clip(req.params.code, 8).toUpperCase();
    const r = await one('SELECT phase FROM rooms WHERE code=?', [code]);
    if (!r) return res.status(404).json({ error: 'No room has that code.' });
    if (r.phase !== 'lobby') return res.status(400).json({ error: 'That room has already started.' });
    if ((await one('SELECT COUNT(*)::int AS n FROM room_players WHERE room_code=?', [code])).n >= MAX_PLAYERS) return res.status(400).json({ error: 'That room is full.' });
    res.json({ code, player: await addPlayer(code, req.body?.name) });
  }));

  app.get('/api/rooms/:code', wrap(async (req, res) => {
    const s = await state(clip(req.params.code, 8).toUpperCase(), clip(req.query.player, 20) || null);
    if (!s) return res.status(404).json({ error: 'This room has closed.' });
    res.json(s);
  }));

  app.post('/api/rooms/:code/start', wrap(async (req, res) => {
    const code = clip(req.params.code, 8).toUpperCase();
    const r = await run("UPDATE rooms SET phase='starting', phase_ends_at = now() + interval '3 seconds' WHERE code=? AND host_player=? AND phase='lobby'", [code, clip(req.body?.player, 20)]);
    if (!r.rowCount) return res.status(400).json({ error: 'Only the person who made the room can start it.' });
    res.json(await state(code, req.body.player));
  }));

  app.post('/api/rooms/:code/answer', wrap(async (req, res) => {
    const code = clip(req.params.code, 8).toUpperCase();
    const { player, index, choice } = req.body || {};
    const r = await one("SELECT idx, phase, phase_ends_at, seconds, now() AS now FROM rooms WHERE code=?", [code]);
    if (!r || r.phase !== 'question' || r.idx !== index) return res.status(400).json({ error: 'Too late for that question.' });
    const ms = Math.max(0, r.seconds * 1000 - (new Date(r.phase_ends_at) - new Date(r.now)));
    if (!(await one('SELECT 1 AS x FROM room_players WHERE room_code=? AND player_id=?', [code, clip(player, 20)]))) return res.status(403).json({ error: 'Join the room first.' });
    await run('INSERT INTO room_answers (room_code, idx, player_id, choice, ms) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', [code, index, clip(player, 20), Number.isInteger(choice) ? choice : null, Math.round(ms)]);
    res.json(await state(code, player));
  }));

  app.post('/api/rooms/:code/leave', wrap(async (req, res) => {
    const code = clip(req.params.code, 8).toUpperCase(), player = clip(req.body?.player, 20);
    const r = await one('SELECT host_player, phase FROM rooms WHERE code=?', [code]);
    if (r) {
      await run('DELETE FROM room_players WHERE room_code=? AND player_id=?', [code, player]);
      const next = await one('SELECT player_id FROM room_players WHERE room_code=? ORDER BY last_seen DESC LIMIT 1', [code]);
      if (!next) await run('DELETE FROM rooms WHERE code=?', [code]);
      else if (r.host_player === player) await run('UPDATE rooms SET host_player=? WHERE code=?', [next.player_id, code]);
    }
    res.json({ ok: true });
  }));
}
