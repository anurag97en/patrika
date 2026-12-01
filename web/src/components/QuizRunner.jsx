import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from './Icon.jsx';

const L = ['a', 'b', 'c', 'd'];
export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function QText({ text }) {
  return <div className="q-text">{String(text).split('\n').map((l, i) => <div key={i}>{l}</div>)}</div>;
}

export function Explanation({ res, q }) {
  return (
    <div className={`explain ${res.correct ? 'ok' : 'bad'}`}>
      <b>{res.correct ? 'Right.' : `Not quite. The answer is (${L[res.answer]}) ${q.options[res.answer]}.`}</b>
      {res.explanation && <p>{res.explanation}</p>}
      {res.article && <Link to={`/r/${res.article.slug}`} className="ul small">From the report: {res.article.title}</Link>}
    </div>
  );
}

export function Results({ result, questions, onRetry, challengeable = true, extra }) {
  const { notify } = useApp();
  const [link, setLink] = useState(null);
  const skipped = result.total - result.correct - result.wrong;
  const send = async () => {
    try {
      const c = await api.post('/api/challenges', { items: questions.map((q) => ({ bank: q.bank, id: q.id })), title: 'Beat my score' });
      const url = `${location.origin}/challenge/${c.id}`;
      setLink(url); navigator.clipboard?.writeText(url); notify('Challenge link copied');
    } catch (e) { notify(e.message); }
  };
  return (
    <div className="results">
      <div className="score-big">
        <div><small>Marks</small><b>{result.score}</b><small>of {result.total * 2}</small></div>
        <div><small>Right</small><b className="ok">{result.correct}</b></div>
        <div><small>Wrong</small><b className="bad">{result.wrong}</b></div>
        <div><small>Left</small><b>{skipped}</b></div>
      </div>
      <p className="muted small">Marked the UPSC way: +2 for a right answer, −0.66 for a wrong one, 0 if left blank.</p>
      {extra}
      <div className="row gap">
        {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
        {challengeable && <button className="btn btn-yellow" onClick={send}><Icon name="share" /> Send as a challenge</button>}
        {link && <code className="small">{link}</code>}
      </div>
      <h3>Solutions</h3>
      <ol className="review">
        {result.results.map((r, i) => (
          <li key={i} className={r.choice == null ? 'skip' : r.correct ? 'ok' : 'bad'}>
            <QText text={r.question} />
            <ul className="opts static">
              {r.options.map((o, k) => <li key={k} className={`${k === r.answer ? 'right' : ''} ${k === r.choice && !r.correct ? 'wrong' : ''}`}><span className="opt-l">{L[k]}</span>{o}</li>)}
            </ul>
            {r.explanation && <p className="muted">{r.explanation}</p>}
            {r.article && <Link className="ul small" to={`/r/${r.article.slug}`}>Read the report: {r.article.title}</Link>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * mode "practice": told right/wrong the moment you answer.
 * mode "test": answers are hidden until you submit; optional time limit (seconds).
 */
export default function QuizRunner({ questions, mode = 'practice', kind = 'daily', refId = null, timeLimit = null, onFinish, challengeable = true, lockAnswers = false }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState({});
  const [checked, setChecked] = useState({});
  const [result, setResult] = useState(null);
  const [marked, setMarked] = useState({});
  const started = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const { notify } = useApp();
  const q = questions[i];

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const elapsed = Math.floor((now - started.current) / 1000);
  const remaining = timeLimit ? timeLimit - elapsed : null;

  const submit = async () => {
    if (result) return;
    const items = questions.map((x) => ({ bank: x.bank, id: x.id, choice: answers[`${x.bank}${x.id}`] ?? null }));
    try {
      const r = await api.post('/api/quiz/submit', { kind, ref: refId, answers: items, seconds: elapsed });
      setResult(r); onFinish?.(r);
    } catch (e) { notify(e.message); }
  };
  useEffect(() => { if (remaining != null && remaining <= 0 && !result) submit(); /* eslint-disable-next-line */ }, [remaining]);

  const choose = async (k) => {
    const key = `${q.bank}${q.id}`;
    if (result || (mode === 'practice' && checked[key]) || (lockAnswers && answers[key] != null)) return;
    setAnswers((a) => ({ ...a, [key]: k }));
    if (mode === 'practice') {
      const r = await api.post('/api/quiz/check', { bank: q.bank, id: q.id, choice: k });
      setChecked((c) => ({ ...c, [key]: r }));
    }
  };
  const bookmarkPyq = async () => {
    if (q.bank !== 'pyq') return;
    const r = await api.post(`/api/pyq/${q.id}/bookmark`);
    setMarked((m) => ({ ...m, [q.id]: r.bookmarked })); notify(r.bookmarked ? 'Bookmarked' : 'Bookmark removed');
  };

  if (!questions.length) return <p className="muted pad">No questions here yet.</p>;
  if (result?.results?.length) return <Results result={result} questions={questions} challengeable={challengeable} />;
  if (result) return <div className="pad"><h3>Saved.</h3><p className="muted">Your answers are in. Marks and the rank list come out at 7 p.m.</p></div>;

  const key = `${q.bank}${q.id}`;
  const chk = checked[key];
  const answeredCount = Object.keys(answers).length;
  return (
    <div className="runner">
      <div className="runner-head">
        <span>Question <b>{i + 1}</b> of {questions.length}</span>
        {q.year && <span className="chip xs">{q.sample ? 'Sample' : `UPSC ${q.year}`}</span>}
        {q.subject && <span className="muted small">{q.subject}{q.topic ? `, ${q.topic}` : ''}</span>}
        <span className="grow" />
        <span className={`clock ${remaining != null && remaining < 60 ? 'warn' : ''}`}><Icon name="clock" /> {fmtClock(remaining ?? elapsed)}</span>
      </div>
      <div className="palette">
        {questions.map((x, k) => {
          const kk = `${x.bank}${x.id}`;
          const c = checked[kk];
          return <button key={k} onClick={() => setI(k)} className={`pal ${k === i ? 'cur' : ''} ${answers[kk] != null ? 'done' : ''} ${c ? (c.correct ? 'ok' : 'bad') : ''}`}>{k + 1}</button>;
        })}
      </div>
      <QText text={q.question} />
      <ul className="opts">
        {q.options.map((o, k) => {
          const picked = answers[key] === k;
          const cls = chk ? (k === chk.answer ? 'right' : picked ? 'wrong' : '') : picked ? 'picked' : '';
          return <li key={k}><button className={cls} onClick={() => choose(k)}><span className="opt-l">{L[k]}</span>{o}</button></li>;
        })}
      </ul>
      {chk && <Explanation res={chk} q={q} />}
      <div className="runner-foot">
        {q.bank === 'pyq' && <button className={`btn ghost ${marked[q.id] ?? q.bookmarked ? 'on' : ''}`} onClick={bookmarkPyq}><Icon name="bookmark" /> Bookmark</button>}
        <button className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="left" /> Back</button>
        <span className="grow" />
        <span className="muted small">{answeredCount} answered</span>
        {i < questions.length - 1
          ? <button className="btn" onClick={() => setI(i + 1)}>{answers[key] == null ? 'Skip' : 'Next'} <Icon name="right" /></button>
          : <button className="btn btn-yellow" onClick={submit}>{mode === 'test' ? 'Submit' : 'Finish'}</button>}
      </div>
    </div>
  );
}
