import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApi } from '../lib/util.jsx';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icon.jsx';
import { QText } from '../components/QuizRunner.jsx';

const SUBJECTS = ['History', 'Art & Culture', 'Polity & Governance', 'Geography', 'Economy', 'Environment & Ecology', 'Science & Technology', 'International Relations & Global Affairs', 'Miscellaneous & General Knowledge'];
const SECS = 30;
const BOTS = [{ name: 'Asha', skill: 0.05 }, { name: 'Ravi', skill: 0 }, { name: 'Meera', skill: -0.07 }];
const L = 'abcd';

function Board({ rows, me }) {
  return (
    <ol className="live-board">
      {[...rows].sort((a, b) => b.score - a.score).map((r) => (
        <li key={r.id || r.name} className={r.id === me || r.me ? 'me' : ''}>
          <span className="avatar sm">{r.name[0]}</span><span>{r.name}{r.host ? ' (host)' : ''}</span><span className="grow" /><b>{r.score.toFixed(2)}</b>
        </li>
      ))}
    </ol>
  );
}

function Solo({ subject, n, onExit }) {
  const meta = useApi('/api/pyq/meta');
  const [qs, setQs] = useState(null);
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState('ask'); // ask | reveal | done
  const [pick, setPick] = useState(null);
  const [res, setRes] = useState(null);
  const [left, setLeft] = useState(SECS);
  const [players, setPlayers] = useState(() => [{ name: 'You', me: true, score: 0, correct: 0 }, ...BOTS.map((b) => ({ ...b, score: 0, correct: 0 }))]);
  const botPicks = useRef({});

  useEffect(() => { api(`/api/pyq/questions?n=${n}${subject ? `&subject=${encodeURIComponent(subject)}` : ''}`).then(setQs); }, [subject, n]);
  const level = meta.data?.me?.answered ? meta.data.me.right / meta.data.me.answered : 0.55;

  useEffect(() => {
    if (!qs || phase !== 'ask') return;
    setLeft(SECS); botPicks.current = {};
    const t = setInterval(() => setLeft((x) => x - 1), 1000);
    return () => clearInterval(t);
  }, [qs, i, phase]);
  useEffect(() => { if (phase === 'ask' && left <= 0) answer(null); /* eslint-disable-next-line */ }, [left]);

  const answer = async (k) => {
    if (phase !== 'ask' || !qs) return;
    const q = qs[i];
    setPick(k);
    const r = k == null ? await api.post('/api/quiz/check', { bank: 'pyq', id: q.id, choice: -1 }) : await api.post('/api/quiz/check', { bank: 'pyq', id: q.id, choice: k });
    setRes(r);
    // bots answer around the player's own standard
    setPlayers((ps) => ps.map((p) => {
      if (p.me) return k == null ? p : { ...p, score: p.score + (r.correct ? 2 : -0.66), correct: p.correct + (r.correct ? 1 : 0) };
      const right = Math.random() < Math.min(0.95, Math.max(0.2, level + p.skill));
      const attempt = Math.random() < 0.9;
      const choice = !attempt ? null : right ? r.answer : [0, 1, 2, 3].filter((x) => x !== r.answer)[Math.floor(Math.random() * 3)];
      botPicks.current[p.name] = choice;
      return choice == null ? p : { ...p, score: p.score + (right ? 2 : -0.66), correct: p.correct + (right ? 1 : 0) };
    }));
    setPhase('reveal');
  };
  const next = () => {
    if (i + 1 >= qs.length) { setPhase('done'); api.post('/api/quiz/submit', { kind: 'play', ref: subject || 'all', answers: [] }).catch(() => {}); return; }
    setI(i + 1); setPick(null); setRes(null); setPhase('ask');
  };

  if (!qs) return <p className="muted">Getting questions…</p>;
  if (!qs.length) return <p className="muted">No questions in this subject yet.</p>;
  if (phase === 'done') {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const rank = sorted.findIndex((p) => p.me) + 1;
    return (
      <div className="play-done">
        <Icon name="trophy" size={40} />
        <h2>{rank === 1 ? 'You won!' : `You came ${['', 'first', 'second', 'third', 'fourth'][rank]}`}</h2>
        <Board rows={players} />
        <div className="row gap"><button className="btn btn-yellow" onClick={onExit}>Play again</button><Link className="btn" to="/pyq">Previous papers</Link></div>
      </div>
    );
  }
  const q = qs[i];
  return (
    <div className="play-grid">
      <div className="card">
        <div className="runner-head"><span>Question <b>{i + 1}</b> of {qs.length}</span><span className="chip xs">{q.sample ? 'Sample' : `UPSC ${q.year}`}</span><span className="grow" /><span className={`clock ${left < 8 ? 'warn' : ''}`}><Icon name="clock" /> {Math.max(0, left)}s</span></div>
        <div className="timebar"><i style={{ width: `${(Math.max(0, left) / SECS) * 100}%` }} /></div>
        <QText text={q.question} />
        <ul className="opts">{q.options.map((o, k) => {
          const cls = res ? (k === res.answer ? 'right' : k === pick ? 'wrong' : '') : '';
          return <li key={k}><button className={cls} onClick={() => answer(k)}><span className="opt-l">{L[k]}</span>{o}
            {phase === 'reveal' && <span className="who">{BOTS.filter((b) => botPicks.current[b.name] === k).map((b) => b.name).join(', ')}</span>}</button></li>;
        })}</ul>
        {res && <div className={`explain ${res.correct ? 'ok' : 'bad'}`}><b>{pick == null ? 'Time up.' : res.correct ? 'Right! +2' : 'Wrong, −0.66'}</b><p>{res.explanation}</p><button className="btn btn-yellow" onClick={next}>{i + 1 >= qs.length ? 'See the result' : 'Next question'}</button></div>}
      </div>
      <div className="card"><div className="eyebrow">Scores</div><Board rows={players} /></div>
    </div>
  );
}

// Live rooms refresh about once a second (the host has no WebSockets). Each player keeps an id for
// this room in sessionStorage, so a page reload rejoins the same seat.
function Room({ name, subject, n, joinCode, onExit }) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null);
  const [seat, setSeat] = useState(null); // { code, player }
  const [pick, setPick] = useState(null);
  const [now, setNow] = useState(Date.now());
  const skew = useRef(0);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  // create or join once
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem('pt-room') || 'null');
        if (saved && (!joinCode || saved.code === joinCode)) { setSeat(saved); return; }
        const r = joinCode ? await api.post(`/api/rooms/${joinCode}/join`, { name }) : await api.post('/api/rooms', { name, subject, n });
        const s = { code: r.code, player: r.player };
        sessionStorage.setItem('pt-room', JSON.stringify(s));
        if (!off) setSeat(s);
      } catch (e) { if (!off) setError(e.message); }
    })();
    return () => { off = true; };
  }, [name, subject, n, joinCode]);

  // poll
  useEffect(() => {
    if (!seat) return;
    let off = false, timer;
    const tick = async () => {
      try {
        const s = await api(`/api/rooms/${seat.code}?player=${encodeURIComponent(seat.player)}`);
        if (off) return;
        skew.current = s.serverNow - Date.now();
        setRoom(s);
        if (s.phase === 'done') return;
      } catch (e) {
        if (off) return;
        if (e.status === 404) { sessionStorage.removeItem('pt-room'); setError(e.message); return; }
      }
      timer = setTimeout(tick, document.hidden ? 3000 : 1000);
    };
    tick();
    return () => { off = true; clearTimeout(timer); };
  }, [seat]);

  useEffect(() => { setPick(room?.yourChoice ?? null); }, [room?.index, room?.yourChoice]);

  const leave = () => {
    if (seat) api.post(`/api/rooms/${seat.code}/leave`, { player: seat.player }).catch(() => {});
    sessionStorage.removeItem('pt-room');
    onExit();
  };
  const act = async (path, body) => {
    try { setRoom(await api.post(`/api/rooms/${seat.code}/${path}`, { player: seat.player, ...body })); } catch (e) { setError(e.message); }
  };

  if (error) return <div><p className="err">{error}</p><button className="btn" onClick={leave}>Back</button></div>;
  if (!room) return <p className="muted">Opening the room…</p>;
  const { phase, code, players, question: q, reveal, you } = room;
  if (phase === 'lobby' || phase === 'starting') return (
    <div className="card lobby">
      <div className="eyebrow">Room code</div>
      <div className="room-code">{code}</div>
      <p className="muted">Friends enter this code under Live quiz, in the Join box.</p>
      <Board rows={players} me={you} />
      {phase === 'starting' ? <p><b>Starting…</b></p> : room.host
        ? <button className="btn btn-yellow" onClick={() => act('start')} disabled={players.length < 1}>Start for everyone</button>
        : <p className="muted">Waiting for the host to start.</p>}
      <button className="btn ghost" onClick={leave}>Leave the room</button>
    </div>
  );
  if (phase === 'done') return <div className="play-done"><Icon name="trophy" size={40} /><h2>Final standings</h2><Board rows={players} me={you} /><button className="btn btn-yellow" onClick={leave}>Done</button></div>;
  const leftS = room.endsAt ? Math.max(0, Math.ceil((room.endsAt - (now + skew.current)) / 1000)) : 0;
  const asking = phase === 'question';
  return (
    <div className="play-grid">
      <div className="card">
        <div className="runner-head"><span>Question <b>{room.index + 1}</b> of {room.total}</span><span className="grow" /><span className={`clock ${asking && leftS < 8 ? 'warn' : ''}`}><Icon name="clock" /> {asking ? `${leftS}s` : '—'}</span></div>
        <div className="timebar"><i style={{ width: `${asking ? (leftS / room.seconds) * 100 : 0}%` }} /></div>
        <QText text={q.question} />
        <ul className="opts">{q.options.map((o, k) => {
          const cls = reveal ? (k === reveal.answer ? 'right' : k === pick ? 'wrong' : '') : k === pick ? 'picked' : '';
          const who = reveal ? players.filter((p) => reveal.picks[p.id] === k && p.id !== you).map((p) => p.name).join(', ') : '';
          return <li key={k}><button className={cls} onClick={() => { if (!asking || pick != null) return; setPick(k); act('answer', { index: room.index, choice: k }); }}>
            <span className="opt-l">{L[k]}</span>{o}{who && <span className="who">{who}</span>}</button></li>;
        })}</ul>
        {asking && <p className="muted small">{room.answered} of {players.filter((p) => p.here).length} have answered</p>}
        {reveal && <div className="explain"><p>{reveal.explanation}</p><p className="muted small">Next question in a moment…</p></div>}
      </div>
      <div className="card"><div className="eyebrow">Room {code}</div><Board rows={players} me={you} /></div>
    </div>
  );
}

function Groups() {
  const { user } = useApp();
  const g = useApi(user && !user.isGuest ? '/api/groups' : null, [user?.id]);
  const [name, setName] = useState(''); const [code, setCode] = useState(''); const [err, setErr] = useState(null);
  if (!user || user.isGuest) return <Link className="btn" to="/account">Sign in to make or join a group</Link>;
  const act = async (fn) => { try { setErr(null); await fn(); g.reload(); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <div className="row gap wrap">
        <input placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={() => act(() => api.post('/api/groups', { name }))}>Make a group</button>
        <input placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn" onClick={() => act(() => api.post('/api/groups/join', { code }))}>Join</button>
      </div>
      {err && <p className="err">{err}</p>}
      {(g.data || []).map((gr) => (
        <div className="card" key={gr.id}>
          <div className="row"><b>{gr.name}</b><span className="grow" /><span className="muted small">Code <code>{gr.code}</code></span></div>
          <table className="tbl"><thead><tr><th>Name</th><th>Today</th><th>Week</th><th>Sunday mock</th><th>PYQs right</th></tr></thead>
            <tbody>{gr.board.map((b) => <tr key={b.id}><td>{b.name}</td><td>{b.today}</td><td>{b.week}</td><td>{b.quizathon}</td><td>{b.pyq}</td></tr>)}</tbody></table>
        </div>
      ))}
    </div>
  );
}

export default function Play() {
  const { user } = useApp();
  const nav = useNavigate();
  const [subject, setSubject] = useState('');
  const [n, setN] = useState(10);
  const [mode, setMode] = useState(null); // solo | host | join
  const [joinCode, setJoinCode] = useState('');
  const [nick, setNick] = useState(user?.name || '');
  const quiz = useApi('/api/edition');
  const name = nick || user?.name || 'Player';
  if (mode === 'solo') return <div className="page"><h1 className="page-title">Live quiz</h1><Solo subject={subject} n={n} onExit={() => setMode(null)} /></div>;
  if (mode === 'host' || mode === 'join') return <div className="page"><h1 className="page-title">Live quiz with friends</h1><Room name={name} subject={subject} n={n} joinCode={mode === 'join' ? joinCode.toUpperCase() : null} onExit={() => setMode(null)} /></div>;
  return (
    <div className="page">
      <h1 className="page-title">Live quiz</h1>
      <p className="lead">Timed Prelims questions, marked the UPSC way, against practice partners or your friends.</p>
      <div className="row gap wrap">
        <Link className="card mini" to={`/quiz?on=${quiz.data?.edition || ''}&m=practice`}><b>Daily quiz</b><span className="muted small">{quiz.data?.quiz.count || 0} questions on {(quiz.data?.quiz.subjects || []).join(', ')}</span></Link>
        <Link className="card mini" to="/pyq"><b>Previous papers</b><span className="muted small">UPSC Prelims questions by year and subject</span></Link>
        <Link className="card mini" to="/quizathon"><b>Sunday mock</b><span className="muted small">25 questions from the week, ranked</span></Link>
      </div>
      <div className="row gap wrap" style={{ margin: '18px 0' }}>
        <label>Subject <select value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">All subjects</option>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>How many <select value={n} onChange={(e) => setN(Number(e.target.value))}>{[5, 10, 15, 20].map((x) => <option key={x} value={x}>{x} questions</option>)}</select></label>
        <label>Your name <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Shown to others" /></label>
      </div>
      <div className="play-modes">
        <div className="card">
          <div className="eyebrow">Solo</div>
          <h3>Race practice partners</h3>
          <p>Three practice partners answer alongside you, pitched near your own accuracy. Each answer is marked at once: +2 if right, −0.66 if wrong.</p>
          <button className="btn btn-primary" onClick={() => setMode('solo')}><Icon name="play" /> Start</button>
        </div>
        <div className="card">
          <div className="eyebrow">With friends, live</div>
          <h3>Open a room</h3>
          <p>Share the room’s code. Everyone gets the same question at the same time, and the board updates after each one.</p>
          <button className="btn btn-primary" onClick={() => setMode('host')}>Open a room</button>
          <div className="row gap" style={{ marginTop: 10 }}><input placeholder="Have a code?" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} /><button className="btn" disabled={!joinCode} onClick={() => setMode('join')}>Join</button></div>
        </div>
        <div className="card">
          <div className="eyebrow">With friends, any time</div>
          <h3>Send a challenge</h3>
          <p>Finish a quiz, then send its link. Friends answer the same questions in their own time, and their scores join yours.</p>
          <div className="row gap"><button className="btn" onClick={() => nav('/pyq?mode=all&n=10')}>Take 10 questions</button><button className="btn" onClick={() => nav(`/quiz?on=${quiz.data?.edition || ''}&m=test`)}>Take today’s quiz</button></div>
          <p className="muted small">Send as a challenge appears under your score.</p>
        </div>
      </div>
      <h3>Your groups</h3>
      <p className="muted">Make a group for your study circle. It keeps a scoreboard for the daily quiz, the week, the Sunday mock and previous-paper practice.</p>
      <Groups />
    </div>
  );
}
