// Quiz (daily), Prelims PYQs playground, Challenge, Quizathon
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApi, Loading, ErrorBox, fmtLong, fmtDay, istToday } from '../lib/util.jsx';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icon.jsx';
import QuizRunner, { QText, Explanation, fmtClock } from '../components/QuizRunner.jsx';

export function Quiz() {
  const [sp, setSp] = useSearchParams();
  const on = sp.get('on') || '';
  const mode = sp.get('m');
  const n = Number(sp.get('n') || 10);
  const { data, error, loading } = useApi(`/api/quiz/daily/${on}?n=${n}`, [on, n]);
  const eds = useApi('/api/editions?limit=30');
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!mode) {
    return (
      <div className="page narrow">
        <h1 className="page-title">Today’s quiz</h1>
        <p className="lead">{data.questions.length} questions from the reports of {fmtDay(data.edition)}, in the Prelims pattern.</p>
        <div className="mode-cards">
          <button className="mode-card" onClick={() => setSp({ on: data.edition, m: 'practice', n })}><b>Practice</b><span>Told right or wrong the moment you answer, with the explanation and the report it came from.</span></button>
          <button className="mode-card" onClick={() => setSp({ on: data.edition, m: 'test', n })}><b>Test</b><span>A clock of {Math.round(n * 1.2)} minutes. Answers and marks at the end, as in the examination.</span></button>
        </div>
        <h3>Another day</h3>
        <div className="chips wrap">{(eds.data || []).map((e) => <button key={e.edition} className={`chip ${e.edition === data.edition ? 'on' : ''}`} onClick={() => setSp({ on: e.edition })}>{fmtLong(e.edition)}</button>)}</div>
      </div>
    );
  }
  return (
    <div className="page narrow">
      <div className="row gap"><h1 className="page-title">Quiz, {fmtLong(data.edition)}</h1><span className="chip on">{mode === 'test' ? 'Test' : 'Practice'}</span><span className="grow" /><button className="btn ghost" onClick={() => setSp({ on: data.edition })}>Change</button></div>
      <QuizRunner key={`${data.edition}${mode}`} questions={data.questions} mode={mode} kind="daily" refId={data.edition} timeLimit={mode === 'test' ? Math.round(n * 72) : null} />
    </div>
  );
}

function Qotd() {
  const { data } = useApi('/api/pyq/qotd');
  const [res, setRes] = useState(null);
  const [pick, setPick] = useState(null);
  if (!data) return null;
  const choose = async (k) => { if (res) return; setPick(k); setRes(await api.post('/api/quiz/check', { bank: 'pyq', id: data.id, choice: k })); };
  return (
    <div className="card qotd">
      <div className="eyebrow">Question of the day <span className="muted">{fmtLong(data.date)}</span></div>
      <div className="muted small">{data.sample ? 'Sample' : `UPSC ${data.year}`}, {data.subject}{data.topic ? `, ${data.topic}` : ''}</div>
      <QText text={data.question} />
      <ul className="opts">{data.options.map((o, k) => <li key={k}><button className={res ? (k === res.answer ? 'right' : k === pick ? 'wrong' : '') : ''} onClick={() => choose(k)}><span className="opt-l">{'abcd'[k]}</span>{o}</button></li>)}</ul>
      {res ? <Explanation res={res} q={data} /> : <p className="muted small">Tap an option to answer.</p>}
    </div>
  );
}

export function Pyq() {
  const meta = useApi('/api/pyq/meta');
  const [sp, setSp] = useSearchParams();
  const [qs, setQs] = useState(null);
  const [custom, setCustom] = useState({ subject: '', n: 10, tricky: false });
  const year = sp.get('year'), mode = sp.get('mode'), subject = sp.get('subject');
  const nq = sp.get('n') || 10;
  useEffect(() => {
    if (!year && !mode) { setQs(null); return; }
    const p = new URLSearchParams({ n: nq, mode: mode || 'all' });
    if (year) p.set('year', year); if (subject) p.set('subject', subject); if (sp.get('tricky')) p.set('qtype', 'tricky');
    api(`/api/pyq/questions?${p}`).then(setQs);
  }, [year, mode, subject, nq, sp]);
  if (meta.loading) return <Loading />;
  const m = meta.data;
  const me = m.me || {};
  const sample = m.total < 200;

  if (qs) return (
    <div className="page narrow">
      <div className="row gap"><h1 className="page-title">{year ? `Prelims ${year}` : mode === 'mistakes' ? 'Retry wrong answers' : mode === 'bookmarks' ? 'Bookmarked questions' : 'Previous-paper quiz'}</h1><span className="grow" /><button className="btn ghost" onClick={() => { setSp({}); meta.reload(); }}>Back to the playground</button></div>
      {qs.length ? <QuizRunner key={sp.toString()} questions={qs} mode="practice" kind="pyq" refId={year || mode} /> : <p className="muted">Nothing here yet.</p>}
    </div>
  );

  return (
    <div className="page">
      <div className="row gap"><h1 className="page-title">Previous papers</h1><span className="grow" /><button className="chip" onClick={() => setSp({ mode: 'bookmarks' })}><Icon name="bookmark" /> Bookmarks {me.bookmarked || 0}</button></div>
      <div className="banner"><b>Live quiz</b> Answer against the clock with practice partners or friends. <Link className="btn btn-primary sm" to="/play">Start</Link></div>
      {sample && <div className="sample-note">This is a sample bank of {m.total} practice questions. Load the real papers with <code>npm run import:pyq prelims.json</code>.</div>}
      <div className="pyq-hero">
        <div>
          <div className="eyebrow">UPSC Prelims, General Studies paper I</div>
          <h2>Past papers, question by question, with explanations.</h2>
          <div className="stats">
            <div><b>{m.total.toLocaleString()}</b>questions</div><div><b>{m.papers}</b>papers</div><div><b>{m.subjects.length}</b>subjects</div><div><b>{m.tricky}</b>multi-statement</div>
          </div>
          <div className="row gap wrap">
            <button className="btn btn-yellow" onClick={() => setSp({ mode: 'all', n: 10 })}>Quick 10</button>
            <button className="btn" onClick={() => setSp({ mode: 'mistakes', n: 50 })}>Retry wrong answers</button>
            <button className="btn" onClick={() => setSp({ mode: 'bookmarks', n: 50 })}>Bookmarked questions</button>
          </div>
          <details className="custom">
            <summary>Custom quiz</summary>
            <div className="row gap wrap">
              <select value={custom.subject} onChange={(e) => setCustom({ ...custom, subject: e.target.value })}><option value="">All subjects</option>{m.subjects.map((s) => <option key={s.subject}>{s.subject}</option>)}</select>
              <select value={custom.n} onChange={(e) => setCustom({ ...custom, n: e.target.value })}>{[5, 10, 15, 20, 25, 50].map((x) => <option key={x} value={x}>{x} questions</option>)}</select>
              <label className="small"><input type="checkbox" checked={custom.tricky} onChange={(e) => setCustom({ ...custom, tricky: e.target.checked })} /> Only multi-statement questions</label>
              <button className="btn" onClick={() => setSp({ mode: 'all', n: custom.n, ...(custom.subject && { subject: custom.subject }), ...(custom.tricky && { tricky: 1 }) })}>Start</button>
            </div>
          </details>
        </div>
        <div className="card progress-card">
          <div className="eyebrow">Progress</div>
          <div className="stats small-stats">
            <div><b>{me.answered ? Math.round((me.right / me.answered) * 100) + '%' : '–'}</b>right</div><div><b>{me.answered || 0}</b>answered</div><div><b>{me.streak || 0}</b>days in a row</div><div><b>{me.bookmarked || 0}</b>bookmarked</div>
          </div>
          <div className="bar"><i style={{ width: `${((me.answered || 0) / m.total) * 100}%` }} /></div>
          <div className="muted small">{me.answered || 0} of {m.total} attempted</div>
          {me.strongest && <div className="small">Best subject: <b>{me.strongest}</b></div>}
          {me.weakest && <div className="small">Needs work: <b>{me.weakest}</b></div>}
        </div>
      </div>
      <h3>By year</h3>
      <p className="muted small">Each ring fills as you answer more of that year’s paper.</p>
      <div className="years">
        {m.years.map((y) => {
          const pct = Math.min(1, (me.byYear?.[y.year] || 0) / y.n);
          return <button key={y.year} className="year" onClick={() => setSp({ year: y.year })} style={{ '--p': `${pct * 360}deg` }}><span>{y.year}</span><small>{y.n} Q</small></button>;
        })}
      </div>
      <h3>By subject</h3>
      <div className="chips wrap">{m.subjects.map((s) => <button key={s.subject} className="chip" onClick={() => setSp({ mode: 'all', subject: s.subject, n: 20 })}>{s.subject} <b>{s.n}</b></button>)}</div>
      <Qotd />
    </div>
  );
}

export function Challenge() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/api/challenges/${id}`, [id]);
  const [go, setGo] = useState(false);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="page narrow">
      <h1 className="page-title">{data.title}</h1>
      {!go ? (
        <>
          <p className="lead">{data.questions.length} questions. Marks as in Prelims. Scores show once you finish.</p>
          <button className="btn btn-yellow" onClick={() => setGo(true)}>Take the challenge</button>
        </>
      ) : <QuizRunner questions={data.questions} mode="test" kind="challenge" refId={data.id} onFinish={reload} challengeable={false} />}
      <h3>Scores</h3>
      <ol className="board">{data.board.map((b, i) => <li key={i}><span>{b.name}</span><b>{b.score}</b><span className="muted small">{b.seconds ? fmtClock(b.seconds) : ''}</span></li>)}</ol>
      {!data.board.length && <p className="muted">No one has finished yet.</p>}
    </div>
  );
}

export function Quizathon() {
  const { data, loading, reload } = useApi('/api/quizathon');
  const { user } = useApp();
  const [paper, setPaper] = useState(null);
  const [err, setErr] = useState(null);
  const nav = useNavigate();
  if (loading) return <Loading />;
  const w = data;
  const t = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const start = async () => { try { setPaper(await api('/api/quizathon/paper')); } catch (e) { setErr(e.message); } };
  if (paper) return <div className="page narrow"><h1 className="page-title">Sunday mock, {fmtLong(paper.day)}</h1><QuizRunner questions={paper.questions} mode="test" kind="quizathon" refId={paper.day} timeLimit={paper.minutes * 60} lockAnswers challengeable={false} onFinish={reload} /></div>;
  return (
    <div className="page narrow">
      <h1 className="page-title">Sunday mock, {fmtLong(w.day)}</h1>
      <div className="timeline" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <div><b>Opens {t(w.opens)}</b>Start whenever you are ready</div>
        <div><b>30 minutes</b>Your timer starts when you begin</div>
        <div><b>Closes {t(w.closes)}</b>Unfinished papers are submitted</div>
        <div><b>Results {t(w.results)}</b>Your rank and the solutions</div>
      </div>
      <p>Twenty-five Prelims-style questions from the week’s reports, {fmtLong(w.from)} to {fmtLong(w.to)}. One attempt. Once you answer a question, you cannot change it.</p>
      {w.attempted ? <p className="ok"><Icon name="check" /> You have taken this week’s paper.</p>
        : w.open ? (user && !user.isGuest ? <button className="btn btn-yellow" onClick={start}>Start my 30 minutes</button> : <button className="btn btn-yellow" onClick={() => nav('/account')}>Sign in to take part</button>)
          : <p className="muted">The mock is closed now. It opens on Sunday at {t(w.opens)}.</p>}
      {err && <p className="err">{err}</p>}
      {w.mine && <div className="card"><b>Your marks: {w.mine.score}</b></div>}
      {w.ranks && <><h3>Rank list</h3><ol className="board">{w.ranks.map((r, i) => <li key={i}><span>{r.name}</span><b>{r.score}</b><span className="muted small">{fmtClock(r.seconds || 0)}</span></li>)}</ol></>}
      <p className="muted small">Today is {fmtLong(istToday())}.</p>
    </div>
  );
}
