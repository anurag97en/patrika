// Prelims desk, Mains desk, and answer writing with feedback.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { useApi, Loading, ErrorBox, GsBadge, fmtLong, fmtShort, fmtDay, srcName } from '../lib/util.jsx';
import { Icon } from '../components/Icon.jsx';
import { fmtClock } from '../components/QuizRunner.jsx';

const words = (t) => (String(t).trim().match(/\S+/g) || []).length;

/* ---------------- Prelims desk ---------------- */
function InNewsArchive() {
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const { data, loading } = useApi(`/api/prelims-index?${new URLSearchParams({ ...(kind && { kind }), ...(q && { q }) })}`, [kind, q]);
  const byDay = {};
  for (const i of data?.items || []) (byDay[i.edition] ||= []).push(i);
  return (
    <>
      <div className="row gap wrap">
        <input className="grow" placeholder="Search names and notes, e.g. Article 21, tiger, FSSAI" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the archive" />
      </div>
      <div className="chips">
        <button className={`chip ${!kind ? 'on' : ''}`} onClick={() => setKind('')}>Everything</button>
        {Object.entries(data?.kinds || {}).map(([k, l]) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l} <b>{data.counts[k] || 0}</b></button>)}
      </div>
      {loading ? <Loading /> : Object.entries(byDay).map(([d, items]) => (
        <section key={d} className="kind-block">
          <h3 style={{ color: 'var(--ink2)' }}>{fmtDay(d)}</h3>
          <ul className="in-news">{items.map((i, k) => <li key={k}><span className="kind">{data.kinds[i.kind]}</span><b>{i.name}</b>{i.note && <p>{i.note}</p>}<Link className="ul small muted" to={`/r/${i.slug}`}>{i.title}</Link></li>)}</ul>
        </section>
      ))}
      {data && !data.items.length && <p className="muted">Nothing matches. Try a shorter word.</p>}
    </>
  );
}

export function PrelimsDesk() {
  const { date } = useParams();
  const [tab, setTab] = useState('today');
  const { data, loading, error } = useApi(`/api/prelims/${date || ''}`, [date]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="page wide">
      <div className="hub-head prelims">
        <div><h1>Prelims desk</h1><span className="muted">{fmtDay(data.edition)}</span></div>
        <span className="grow" />
        <Link className="btn btn-prelims" to={`/quiz?on=${data.edition}&m=practice`}><Icon name="list" /> Practise today’s {data.quiz} questions</Link>
      </div>
      <div className="tabs">
        <button className={`tab ${tab === 'today' ? 'on' : ''}`} onClick={() => setTab('today')}>In the news today</button>
        <button className={`tab ${tab === 'archive' ? 'on' : ''}`} onClick={() => setTab('archive')}>Archive by category</button>
      </div>
      {tab === 'archive' ? <InNewsArchive /> : (
        <div className="hub-grid">
          <div>
            {data.groups.map((g) => (
              <section key={g.kind} className="kind-block">
                <h3>{g.label}</h3>
                <ul className="in-news">{g.items.map((i, k) => <li key={k}><b>{i.name}</b>{i.note && <p>{i.note}</p>}<Link className="ul small muted" to={`/news/${data.edition}/${i.slug}`}>{i.title}</Link></li>)}</ul>
              </section>
            ))}
            {!data.groups.length && <p className="muted">No Prelims material marked for this day yet.</p>}
            {data.facts.length > 0 && (
              <section className="kind-block">
                <h3>Facts to remember</h3>
                <ul className="facts-list">{data.facts.map((f, i) => <li key={i}><span>{f.text} <Link className="muted small ul" to={`/news/${data.edition}/${f.slug}`}>{f.title}</Link></span></li>)}</ul>
              </section>
            )}
          </div>
          <aside className="hub-side">
            <Link className="hub-link" to={`/quiz?on=${data.edition}&m=test`}><b>Take today’s test</b><span>{data.quiz} questions, timed, marked +2 / −0.66</span></Link>
            <Link className="hub-link" to="/pyq"><b>Previous papers</b><span>UPSC Prelims questions by year and subject</span></Link>
            <Link className="hub-link" to="/pyq?mode=mistakes&n=50"><b>Retry wrong answers</b><span>Questions you got wrong before</span></Link>
            <Link className="hub-link" to="/play"><b>Live quiz</b><span>Race practice partners or friends</span></Link>
            <Link className="hub-link" to="/quizathon"><b>Sunday mock</b><span>25 questions from the week</span></Link>
            <h4 style={{ margin: '12px 0 0' }}>Most Prelims-heavy today</h4>
            {data.reports.slice(0, 5).map((a) => <Link key={a.slug} className="ul small" to={`/news/${a.edition}/${a.slug}?lens=prelims`}>{a.shortTitle || a.title}</Link>)}
          </aside>
        </div>
      )}
    </div>
  );
}

/* ---------------- Mains desk ---------------- */
export function MainsDesk() {
  const { date } = useParams();
  const { data, loading, error } = useApi(`/api/mains/${date || ''}`, [date]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="page wide">
      <div className="hub-head mains">
        <div><h1>Mains desk</h1><span className="muted">{fmtDay(data.edition)}</span></div>
        <span className="grow" />
        <Link className="btn" to="/mains/answers">All my answers</Link>
      </div>
      <div className="hub-grid">
        <div>
          {data.daily && (
            <div className="daily-q">
              <b className="small">Today’s answer, {data.daily.marks} marks, about {data.daily.marks === 15 ? 250 : 150} words, {data.daily.gs}</b>
              <p>{data.daily.question}</p>
              <Link className="btn btn-mains" to={`/mains/write?article=${data.daily.slug}`}><Icon name="pen" /> Write it now</Link>
              <span className="muted small" style={{ marginLeft: 10 }}>Based on {data.daily.title}</span>
            </div>
          )}
          <h3>Today’s issues</h3>
          {data.issues.map((a) => (
            <div className="issue-row" key={a.slug}>
              <div>
                <div className="row gap small"><GsBadge gs={a.gs} /><span className="muted">{a.subject}</span><span className="muted">{srcName(a)}</span></div>
                <h3><Link to={`/news/${a.edition}/${a.slug}?lens=mains`}>{a.title}</Link></h3>
                {a.mainsAngle.issue && <p className="issue">{a.mainsAngle.issue}</p>}
                <details>
                  <summary>See the points</summary>
                  {[['Background', 'background'], ['In favour', 'positives'], ['Concerns', 'concerns'], ['Way forward', 'way_forward']].map(([l, k]) => a.mainsAngle[k]?.length > 0 && (
                    <div key={k}><b>{l}</b><ul>{a.mainsAngle[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                  ))}
                  {a.pyq && <p><b>Asked before ({a.pyq.sample ? 'sample' : `UPSC ${a.pyq.year}`}):</b> {a.pyq.question}</p>}
                </details>
              </div>
              <div><Link className="btn sm" to={`/mains/write?article=${a.slug}`}><Icon name="pen" /> Write</Link></div>
            </div>
          ))}
          {!data.issues.length && <p className="muted">No report today carries a strong Mains angle.</p>}
        </div>
        <aside className="hub-side">
          <h4 style={{ margin: 0 }}>Your recent answers</h4>
          {data.mine.length ? (
            <ul className="ans-list">{data.mine.map((x) => <li key={x.id}><span className="sc">{x.status === 'done' ? `${x.score}/${x.max}` : x.status === 'error' ? '!' : '…'}</span><Link className="ul small" to={`/mains/answers/${x.id}`}>{x.question.slice(0, 90)}{x.question.length > 90 ? '…' : ''}</Link></li>)}</ul>
          ) : <p className="muted small">None yet. Write today’s answer to start.</p>}
          <Link className="hub-link" to="/gs"><b>GS topics</b><span>Past questions and points by topic</span></Link>
          <Link className="hub-link" to="/case-law"><b>Case laws</b><span>Judgments to cite</span></Link>
          <Link className="hub-link" to="/key-data"><b>Data to quote</b><span>Figures with their source</span></Link>
          <Link className="hub-link" to="/committees"><b>Committees</b><span>What each recommended</span></Link>
          <Link className="hub-link" to="/best-practices"><b>Best practices</b><span>Examples from States and countries</span></Link>
          <Link className="hub-link" to={`/e/${data.edition}?tab=editorial&lens=mains`}><b>Today’s editorials</b><span>Read with the Mains lens on</span></Link>
        </aside>
      </div>
    </div>
  );
}

/* ---------------- Answer writing ---------------- */
function Feedback({ a, model, onRewrite }) {
  const f = a.feedback || {};
  const Item = ({ ok, children }) => <li className={ok ? 'ok' : 'no'}><Icon name={ok ? 'check' : 'x'} size={14} /><span>{children}</span></li>;
  return (
    <div className="write-grid">
      <div>
        <div className="fb-score"><b>{a.score}</b><span className="muted">out of {a.max}</span></div>
        <p>{f.summary}</p>
        <p className="muted small">{a.by === 'llm' ? 'Reviewed by AI against a UPSC-style rubric.' : 'Quick check: structure, the report’s points, useful terms, evidence and length. Add an AI key on the server for a full review.'}</p>
        <div className="fb-sec"><h4>Structure</h4>
          <ul className="fb-list">
            {f.structure && ['intro', 'body', 'conclusion'].map((k) => <Item key={k} ok={f.structure[k]?.ok}><b>{{ intro: 'Introduction', body: 'Body', conclusion: 'Conclusion' }[k]}.</b> {f.structure[k]?.comment}</Item>)}
            {f.demand && <Item ok={f.demand.met}><b>What the question asks.</b> {f.demand.comment}</Item>}
          </ul>
        </div>
        {f.covered?.length > 0 && <div className="fb-sec"><h4>Points you made</h4><ul className="fb-list">{f.covered.map((x, i) => <Item key={i} ok>{x}</Item>)}</ul></div>}
        {f.missed?.length > 0 && <div className="fb-sec"><h4>Points to add</h4><ul className="fb-list">{f.missed.map((x, i) => <Item key={i}>{x}</Item>)}</ul></div>}
        {f.value_addition?.length > 0 && <div className="fb-sec"><h4>Terms and evidence that would lift it</h4><div className="tags">{f.value_addition.map((x) => <span key={x} className="tag">{x}</span>)}</div></div>}
        <div className="fb-sec"><h4>Evidence and length</h4><p style={{ margin: 0 }}>{f.examples} {f.length}</p></div>
        {(f.better_intro || f.better_conclusion) && <div className="fb-sec"><h4>Stronger opening and ending</h4>{f.better_intro && <p>{f.better_intro}</p>}{f.better_conclusion && <p>{f.better_conclusion}</p>}</div>}
        <div className="row gap" style={{ marginTop: 18 }}>
          {onRewrite && <button className="btn btn-mains" onClick={onRewrite}>Rewrite this answer</button>}
          <Link className="btn" to="/mains">Back to the Mains desk</Link>
        </div>
      </div>
      <aside>
        <h4 style={{ marginTop: 0 }}>Your answer</h4>
        <p className="write-q" style={{ fontSize: 16 }}>{a.question}</p>
        <textarea className="booklet" readOnly rows={18} value={a.text} />
        {model && (
          <details style={{ marginTop: 12 }}>
            <summary className="ul">Points from the report</summary>
            {[['In favour', 'positives'], ['Concerns', 'concerns'], ['Way forward', 'way_forward']].map(([l, k]) => model[k]?.length > 0 && <div key={k}><b>{l}</b><ul>{model[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
          </details>
        )}
      </aside>
    </div>
  );
}

const MARKING = { queued: 'Waiting for the examiner', reading: 'Reading your handwriting', marking: 'Marking your answer' };

/** Keeps an answer fresh while it is being marked in the background. */
function useMarked(initial) {
  const [a, setA] = useState(initial);
  useEffect(() => { setA(initial); }, [initial]);
  useEffect(() => {
    if (!a || !MARKING[a.status]) return;
    const t = setTimeout(async () => { try { setA(await api(`/api/answers/${a.id}`)); } catch { /* try again next tick */ } }, 2500);
    return () => clearTimeout(t);
  }, [a]);
  return [a, setA];
}

function Marked({ a, model, onRewrite }) {
  const { notify } = useApp();
  const [x, setX] = useMarked(a);
  if (!x) return null;
  if (MARKING[x.status]) return <div className="card"><div className="progress-line"><span className="spinner" />{MARKING[x.status]}…</div><p className="muted small">This takes up to a minute. You can leave this page; the result will be under My answers.</p></div>;
  if (x.status === 'error') return (
    <div className="card"><p className="err">{x.error || 'The answer could not be marked.'}</p>
      <button className="btn" onClick={async () => { try { await api.post(`/api/answers/${x.id}/retry`); setX({ ...x, status: 'queued' }); } catch (e) { notify(e.message); } }}>Try again</button></div>
  );
  return <Feedback a={x} model={model ?? x.model} onRewrite={onRewrite} />;
}

export function AnswerView() {
  const { id } = useParams();
  const { data, loading, error } = useApi(`/api/answers/${id}`, [id]);
  const nav = useNavigate();
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return <div className="page wide"><h1 className="page-title">Feedback on your answer</h1><Marked a={data} model={data.model} onRewrite={data.slug ? () => nav(`/mains/write?article=${data.slug}`) : null} /></div>;
}

export function AnswersList() {
  const { data, loading } = useApi('/api/answers');
  if (loading) return <Loading />;
  return (
    <div className="page narrow">
      <h1 className="page-title">My answers</h1>
      {!data.length && <p className="muted">You have not written an answer yet. <Link className="ul" to="/mains/write">Write one now</Link>.</p>}
      <ul className="ans-list">{data.map((x) => <li key={x.id}><span className="sc">{x.status === 'done' ? `${x.score}/${x.max}` : x.status === 'error' ? '!' : '…'}</span><span className="grow"><Link className="ul" to={`/mains/answers/${x.id}`}>{x.question}</Link><br /><span className="muted small">{fmtLong(x.createdAt.slice(0, 10))}, {x.source === 'photo' ? 'handwritten' : 'typed'}{x.seconds ? `, ${fmtClock(x.seconds)}` : ''}</span></span></li>)}</ul>
    </div>
  );
}

export function WriteAnswer() {
  const [sp] = useSearchParams();
  const slug = sp.get('article');
  const { notify } = useApp();
  const q = useApi(slug ? `/api/answer-question?slug=${slug}` : null, [slug]);
  const today = useApi('/api/mains');
  const [question, setQuestion] = useState('');
  const [marks, setMarks] = useState(10);
  const [text, setText] = useState('');
  const [started, setStarted] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const photoRef = useRef(null);

  useEffect(() => { if (q.data) { setQuestion(q.data.question || ''); setMarks(q.data.marks || 10); } }, [q.data]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const limit = marks === 15 ? 250 : 150;
  const target = marks === 15 ? 11 * 60 : 7 * 60;
  const elapsed = started ? Math.floor((now - started) / 1000) : 0;
  const wc = words(text);

  const submit = async () => {
    setBusy(true);
    try { setResult(await api.post('/api/answers', { question, marks, text, slug: fixed ? slug : undefined, seconds: elapsed || null })); document.querySelector('.main')?.scrollTo(0, 0); }
    catch (e) { notify(e.message); }
    setBusy(false);
  };
  const submitPhotos = async (files) => {
    if (!files.length) return;
    if (files.length > 8) return notify('Send at most 8 pages.');
    setBusy(true);
    try {
      const { compressImage, toBase64 } = await import('../lib/reader.js');
      const photos = [];
      for (const f of [...files]) photos.push({ mime: 'image/jpeg', b64: await toBase64(await compressImage(f, 1600)) });
      setResult(await api.post('/api/answers', { question, marks, photos, slug: fixed ? slug : undefined, seconds: elapsed || null }));
    } catch (e) { notify(e.message); }
    setBusy(false);
  };

  if (result) return <div className="page wide"><h1 className="page-title">Feedback on your answer</h1><Marked a={result} model={q.data?.model} onRewrite={() => { setResult(null); setStarted(null); }} /></div>;
  if (slug && q.loading) return <Loading />;
  const fixed = Boolean(q.data);
  const canPhoto = Boolean(q.data?.handwriting ?? today.data?.handwriting);

  return (
    <div className="page wide">
      <h1 className="page-title">Answer writing</h1>
      {slug && !fixed && <p className="err">That report is not available. Pick another question below.</p>}
      {!fixed && (
        <div className="card">
          <b>Pick a question</b>
          {(today.data?.issues || []).slice(0, 5).map((a) => <div key={a.slug} style={{ marginTop: 8 }}><Link className="ul" to={`/mains/write?article=${a.slug}`}>{a.mainsAngle.question}</Link> <span className="muted small">{a.gs}, {a.mainsAngle.marks || 10} marks</span></div>)}
          <p className="muted small" style={{ marginBottom: 0 }}>Or type your own question below.</p>
        </div>
      )}
      <div className="write-grid">
        <div>
          {fixed ? <p className="write-q">{question}</p> : <textarea rows={3} style={{ width: '100%' }} placeholder="Type the question you want to answer" value={question} onChange={(e) => setQuestion(e.target.value)} />}
          <div className="write-bar">
            <div className="seg" role="group" aria-label="Marks">
              {[10, 15].map((m) => <button key={m} className={`${marks === m ? 'on mains' : ''}`} onClick={() => setMarks(m)}>{m} marks</button>)}
            </div>
            <span className="muted small">About {limit} words in {target / 60} minutes</span>
            <span className="grow" />
            <span className={`clock ${elapsed > target ? 'warn' : ''}`}><Icon name="clock" /> {fmtClock(elapsed)} of {fmtClock(target)}</span>
            <span className={`wc ${wc > limit * 1.15 ? 'over' : ''}`}>{wc} words</span>
          </div>
          <textarea className="booklet" rows={20} value={text} placeholder="Introduction: set out the issue in two or three lines.&#10;&#10;Body: one point per paragraph or numbered line. Back each with a fact, a judgment or an example.&#10;&#10;Conclusion: a balanced way forward."
            onChange={(e) => { if (!started) setStarted(Date.now()); setText(e.target.value); }} aria-label="Your answer" />
          <div className="row gap wrap" style={{ marginTop: 12 }}>
            <button className="btn btn-mains" disabled={busy || wc < 20 || !question.trim()} onClick={submit}>{busy ? 'Sending…' : 'Get feedback'}</button>
            <button className="btn" disabled={busy || !question.trim() || !canPhoto} onClick={() => photoRef.current.click()} title="Photograph each page of a handwritten answer"><Icon name="upload" /> Upload handwritten pages</button>
            <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => { submitPhotos(e.target.files); e.target.value = ''; }} />
            {!canPhoto && <span className="muted small">Reading handwriting needs an AI key on the server.</span>}
          </div>
        </div>
        <aside className="card">
          <b>How it is marked</b>
          <ul className="fb-list">
            <li className="ok"><Icon name="check" size={14} /><span>An opening that frames the issue, not a definition copied from a textbook.</span></li>
            <li className="ok"><Icon name="check" size={14} /><span>Every part of the question answered, as its directive word asks: discuss, examine, critically analyse.</span></li>
            <li className="ok"><Icon name="check" size={14} /><span>Points backed by evidence: data, a judgment, a committee, a scheme, an example.</span></li>
            <li className="ok"><Icon name="check" size={14} /><span>A way forward that is specific and balanced.</span></li>
            <li className="ok"><Icon name="check" size={14} /><span>Within the word limit. In the exam, space and time are fixed.</span></li>
          </ul>
          {q.data?.model && (
            <details style={{ marginTop: 10 }}>
              <summary className="ul">Show the points from the report (try first without them)</summary>
              {[['In favour', 'positives'], ['Concerns', 'concerns'], ['Way forward', 'way_forward']].map(([l, k]) => q.data.model[k]?.length > 0 && <div key={k}><b>{l}</b><ul>{q.data.model[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
              {q.data.model.keywords?.length > 0 && <p className="small"><b>Useful terms:</b> {q.data.model.keywords.join(', ')}</p>}
            </details>
          )}
          {fixed && <p className="small"><Link className="ul" to={`/r/${slug}`}>Read the report again</Link></p>}
          <p className="muted small">Written on {fmtShort(new Date().toISOString().slice(0, 10))}. Your answers are kept under My answers.</p>
        </aside>
      </div>
    </div>
  );
}
