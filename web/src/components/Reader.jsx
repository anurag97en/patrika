import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { useApi, fmtLong, Rich, plain, GsBadge, srcName, Loading, ErrorBox } from '../lib/util.jsx';
import { Icon } from './Icon.jsx';
import Body from './Body.jsx';
import Notebook from './Notebook.jsx';

const KIND = { case_law: ['Case law', '/case-law'], committee: ['Committee', '/committees'], key_data: ['Data to quote', '/key-data'], best_practice: ['Best practice', '/best-practices'] };
const TYPE_LABEL = { news: 'News', explained: 'Explained', editorial: 'Editorial', feature: 'Feature' };
const IN_NEWS = { place: 'Place', species: 'Species and environment', scheme: 'Scheme or mission', body: 'Institution', report: 'Report or index', law: 'Constitution and law', term: 'Science and tech' };
const L = 'abcd';
const SIDE_BESIDE = '(min-width: 1800px)'; // keep in step with the .side drawer breakpoint in styles.css

function useSpeech(paragraphs) {
  const [state, setState] = useState({ on: false, paused: false, para: -1, rate: 1 });
  const ref = useRef(state); ref.current = state;
  const speakFrom = useCallback((i, rate) => {
    const synth = window.speechSynthesis;
    if (!synth || i >= paragraphs.length) { setState((s) => ({ ...s, on: false, para: -1 })); return; }
    const u = new SpeechSynthesisUtterance(paragraphs[i]);
    const v = synth.getVoices().find((x) => /en[-_]IN/i.test(x.lang)) || synth.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    u.rate = rate;
    u.onend = () => { if (ref.current.on && !ref.current.paused) speakFrom(i + 1, ref.current.rate); };
    setState((s) => ({ ...s, on: true, paused: false, para: i }));
    synth.speak(u);
    document.querySelector(`.report-body p[data-p="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [paragraphs]);
  const stop = useCallback(() => { setState((s) => ({ ...s, on: false, paused: false, para: -1 })); ref.current.on = false; window.speechSynthesis?.cancel(); }, []);
  useEffect(() => stop, [paragraphs, stop]);
  return {
    ...state,
    toggle() {
      const synth = window.speechSynthesis;
      if (!synth) return false;
      if (!state.on) { synth.cancel(); speakFrom(0, state.rate); }
      else if (state.paused) { synth.resume(); setState((s) => ({ ...s, paused: false })); }
      else { synth.pause(); setState((s) => ({ ...s, paused: true })); }
      return true;
    },
    stop,
    setRate(r) { setState((s) => ({ ...s, rate: r })); if (state.on) { window.speechSynthesis.cancel(); ref.current.on = true; setTimeout(() => speakFrom(Math.max(0, state.para), r), 50); } },
  };
}

function FindBar({ find, setFind, onClose }) {
  const inp = useRef(null);
  useEffect(() => inp.current?.focus(), []);
  const n = find.matches.length;
  const go = (d) => setFind((f) => ({ ...f, cur: n ? (f.cur + d + n) % n : 0 }));
  return (
    <div className="findbar">
      <Icon name="find" />
      <input ref={inp} value={find.q} placeholder="Find in this report" onChange={(e) => setFind((f) => ({ ...f, q: e.target.value, cur: 0 }))}
        onKeyDown={(e) => { if (e.key === 'Enter') go(e.shiftKey ? -1 : 1); if (e.key === 'Escape') onClose(); }} />
      <span className="muted small">{find.q ? `${n ? find.cur + 1 : 0} of ${n}` : ''}</span>
      <button className="icon-btn" onClick={() => go(-1)} aria-label="Previous match"><Icon name="left" /></button>
      <button className="icon-btn" onClick={() => go(1)} aria-label="Next match"><Icon name="right" /></button>
      <button className="icon-btn" onClick={onClose} aria-label="Close find"><Icon name="x" /></button>
    </div>
  );
}

function SaveLine({ on, onClick, title = 'Save this line to My notes' }) {
  return <button className={`save-line ${on ? 'on' : ''}`} title={on ? 'Saved to My notes. Click to remove.' : title} aria-pressed={on} onClick={onClick}><Icon name={on ? 'check' : 'save'} size={14} /></button>;
}

function MiniQuiz({ q }) {
  const [pick, setPick] = useState(null);
  const [res, setRes] = useState(null);
  const choose = async (k) => { if (res) return; setPick(k); setRes(await api.post('/api/quiz/check', { bank: q.bank, id: q.id, choice: k })); };
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="q-text" style={{ fontSize: 15.5 }}>{q.question.split('\n').map((l, i) => <div key={i}>{l}</div>)}</div>
      <ul className="opts">{q.options.map((o, k) => <li key={k}><button className={res ? (k === res.answer ? 'right' : k === pick ? 'wrong' : '') : ''} onClick={() => choose(k)}><span className="opt-l">{L[k]}</span>{o}</button></li>)}</ul>
      {res && <div className={`explain ${res.correct ? 'ok' : 'bad'}`}><b>{res.correct ? 'Correct.' : `The answer is (${L[res.answer]}).`}</b><p>{res.explanation}</p></div>}
    </div>
  );
}

function PrelimsPanel({ r, saved, saveLine }) {
  const p = r.prelims || {};
  return (
    <div className="pp">
      <h4><Icon name="target" /> In the news</h4>
      {(p.in_news || []).length ? (
        <ul className="in-news">{p.in_news.map((n, i) => <li key={i}><span className="kind">{IN_NEWS[n.kind] || n.kind}</span><b>{n.name}</b>{n.note && <p>{n.note}</p>}</li>)}</ul>
      ) : <p className="muted small">Nothing specific to Prelims in this report.</p>}
      {(p.facts || []).length > 0 && <>
        <h4><Icon name="check" /> Facts to remember</h4>
        <ul className="facts-list">{p.facts.map((f, i) => <li key={i}><span>{f}</span><SaveLine on={saved.has(f)} onClick={() => saveLine(f, 'Prelims')} /></li>)}</ul>
      </>}
      <h4><Icon name="list" /> Try a question</h4>
      {r.quiz?.length ? r.quiz.map((q) => <MiniQuiz key={q.id} q={q} />) : <p className="muted small">No question from this report. <Link className="ul" to={`/quiz?on=${r.edition}&m=practice`}>Take today’s quiz</Link></p>}
    </div>
  );
}

function MainsPanel({ r, saved, saveLine }) {
  const m = r.mainsAngle || {};
  const sec = (title, list) => list?.length > 0 && (
    <>
      <h4>{title}</h4>
      <ul className="facts-list">{list.map((x, i) => <li key={i}><span>{x}</span><SaveLine on={saved.has(x)} onClick={() => saveLine(x, 'Mains')} /></li>)}</ul>
    </>
  );
  return (
    <div className="mp">
      <div className="row gap wrap" style={{ marginTop: 14 }}>
        <GsBadge gs={r.gs} /><Link className="ul small" to={`/gs/${r.gsTopic}`}>{r.subject}</Link>
        {r.tags.filter((t) => t.name !== r.subject).slice(0, 3).map((t) => <Link key={t.slug} className="tag ghost" to={`/syllabus/${t.slug}`}>{t.name}</Link>)}
      </div>
      {m.issue && <p className="issue">{m.issue}</p>}
      {sec('Background', m.background)}
      {sec('In favour', m.positives)}
      {sec('Concerns', m.concerns)}
      {sec('Way forward', m.way_forward)}
      {m.keywords?.length > 0 && <><h4>Words worth using</h4><div className="kw">{m.keywords.map((k) => <span key={k}>{k}</span>)}</div></>}
      {r.mainsPyq && (
        <div className="mq">
          <b className="small">Previous-year question, {r.mainsPyq.sample ? 'sample' : `UPSC ${r.mainsPyq.year}`}, {r.mainsPyq.paper}</b>
          <p>{r.mainsPyq.question}</p>
          <span className="small">How this report helps: {r.mainsPyq.adds}</span>
        </div>
      )}
      {m.question && (
        <div className="mq">
          <b className="small">Practise this question, {m.marks || 10} marks, about {m.marks === 15 ? 250 : 150} words</b>
          <p>{m.question}</p>
          <Link className="btn btn-mains" to={`/mains/write?article=${r.slug}`}><Icon name="pen" /> Write an answer</Link>
        </div>
      )}
    </div>
  );
}

function SidePanel({ r, tab, setTab, reload, nbSignal, collapsed, setCollapsed }) {
  const { notify } = useApp();
  const saved = new Set(r.mine.notes.filter((n) => n.origin === 'inshort').map((n) => n.text));
  const saveLine = async (line, kind = null) => {
    const res = await api.post(`/api/articles/${r.slug}/notes`, { origin: 'inshort', text: plain(line), kind });
    notify(res.removed ? 'Removed from My notes' : `Saved to My notes${kind ? ` under ${kind}` : ''}`);
    reload();
  };
  if (collapsed) return <button className="side-open" onClick={() => setCollapsed(false)} title="Key points, Prelims and Mains angles, notes (1 to 4)"><Icon name="panel" /> Key points</button>;
  return (
    <aside className="side" aria-label="About this report">
      <div className="tabs2" role="tablist">
        {[['short', 'Key points', ''], ['prelims', 'Prelims', 'prelims'], ['mains', 'Mains', 'mains'], ['nb', 'My notes', '']].map(([k, l, c]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`${tab === k ? 'on' : ''} ${c}`} onClick={() => setTab(k)}>{l}</button>
        ))}
        <button className="icon-btn" onClick={() => setCollapsed(true)} title="Hide this panel"><Icon name="right" /></button>
      </div>
      <div className="side-scroll">
        {tab === 'short' && (
          <>
            <ul className="inshort" style={{ marginTop: 8 }}>
              {r.inShort.map((l, i) => <li key={i}><span><Rich text={l} /></span><SaveLine on={saved.has(plain(l))} onClick={() => saveLine(l)} /></li>)}
            </ul>
            {r.entities.map((e) => (
              <div key={e.id} className="ent-card">
                <div className="eyebrow">{KIND[e.kind][0]}</div>
                <b>{e.name}{e.year ? `, ${e.year}` : ''}</b>
                {e.meta && <div className="muted small">{e.meta}</div>}
                <ul>{e.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
              </div>
            ))}
            <h4 style={{ margin: '18px 0 8px' }}>Filed under</h4>
            <div className="tags">
              {r.tags.map((t) => <Link key={t.slug} to={`/syllabus/${t.slug}`} className="tag"><GsBadge gs={t.paper} />{t.name}</Link>)}
              {[...new Set(r.entities.map((e) => e.kind))].map((k) => <Link key={k} to={KIND[k][1]} className="tag">{KIND[k][0]}</Link>)}
              {r.keywords.map((k) => <Link key={k} to={`/search?q=${encodeURIComponent(k)}`} className="tag ghost">{k}</Link>)}
            </div>
          </>
        )}
        {tab === 'prelims' && <PrelimsPanel r={r} saved={saved} saveLine={saveLine} />}
        {tab === 'mains' && <MainsPanel r={r} saved={saved} saveLine={saveLine} />}
        {tab === 'nb' && <Notebook report={r} onChange={reload} focusSignal={nbSignal} />}
      </div>
    </aside>
  );
}

export default function Reader({ slug, onPrev, onNext, prevSlug, nextSlug }) {
  const { data: r, error, loading, reload } = useApi(slug ? `/api/articles/${slug}` : null, [slug]);
  const { prefs, setPrefs, notify, markRead, setBookmarked } = useApp();
  const nav = useNavigate();
  const [hlMode, setHlMode] = useState(false);
  const [tab, setTab] = useState('short');
  const [nbSignal, setNbSignal] = useState(0);
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFindState] = useState({ q: '', cur: 0, matches: [] });
  // The side panel sits beside the report only on wide screens. On narrower ones it would squeeze the text to a
  // thin strip, so there it opens on demand, over the report (see .side in styles.css).
  const [sideCollapsed, setSideCollapsed] = useState(() => !matchMedia(SIDE_BESIDE).matches);
  const [pop, setPop] = useState(null);
  const scrollRef = useRef(null);
  const paragraphs = useMemo(() => r?.body || [], [r]);
  const speech = useSpeech(paragraphs);
  const fontScale = prefs.fontScale;

  const setFind = (fn) => setFindState((f) => {
    const n = typeof fn === 'function' ? fn(f) : fn;
    const matches = [];
    if (n.q.trim()) paragraphs.forEach((p, pi) => { let i = p.toLowerCase().indexOf(n.q.toLowerCase()); while (i >= 0) { matches.push({ p: pi, s: i, e: i + n.q.length }); i = p.toLowerCase().indexOf(n.q.toLowerCase(), i + 1); } });
    return { ...n, matches, cur: Math.min(n.cur, Math.max(0, matches.length - 1)) };
  });
  useEffect(() => { document.querySelector(`mark[data-fid="${find.cur}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [find.cur, find.matches.length]);
  useEffect(() => {
    if (!pop) return;
    const h = (e) => { if (!e.target.closest('.sel-pop')) setPop(null); };
    const t = setTimeout(() => document.addEventListener('mousedown', h), 0);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', h); };
  }, [pop]);
  useEffect(() => { setHlMode(false); setFindOpen(false); setFindState({ q: '', cur: 0, matches: [] }); setPop(null); scrollRef.current?.scrollTo(0, 0); }, [slug]);

  // count a read after 8 seconds on the report
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => { api.post(`/api/articles/${r.slug}/read`).catch(() => {}); markRead(r.slug); }, 8000);
    return () => clearTimeout(t);
  }, [r, markRead]);

  const bookmark = useCallback(async () => {
    const res = await api.post(`/api/articles/${r.slug}/bookmark`);
    setBookmarked(r.slug, res.bookmarked); notify(res.bookmarked ? 'Saved. Find it under Saved.' : 'Removed from Saved'); reload();
  }, [r, notify, reload, setBookmarked]);

  const addHighlight = useCallback(async (text, para) => {
    if (!text || text.length < 3) return;
    if (r.mine.highlights.some((h) => h.text === text)) return;
    try { await api.post(`/api/articles/${r.slug}/highlights`, { text, para }); reload(); } catch (e) { notify(e.message); }
  }, [r, reload, notify]);

  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!text || text.length < 3) return;
    const p = sel.anchorNode?.parentElement?.closest('[data-p]');
    if (!p) return;
    const para = Number(p.dataset.p);
    if (hlMode) { addHighlight(text, para); sel.removeAllRanges(); return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    setPop({ x: rect.left + rect.width / 2, y: rect.top, text, para });
  };

  const share = (net) => {
    const url = `${location.origin}/news/${r.edition}/${r.slug}`;
    const msg = `${r.title}\n\n${plain(r.inShort[0] || r.summary || '')}`;
    const links = {
      telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(msg)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(msg + '\n' + url)}`,
      x: `https://x.com/intent/post?text=${encodeURIComponent(r.title)}&url=${encodeURIComponent(url)}`,
    };
    if (net === 'copy') { navigator.clipboard?.writeText(url); notify('Link copied'); return; }
    if (net === 'native') { if (navigator.share) navigator.share({ title: r.title, text: msg, url }).catch(() => {}); else { navigator.clipboard?.writeText(url); notify('Link copied'); } return; }
    window.open(links[net], '_blank', 'noopener');
  };

  const openTab = (t) => { setTab(t); setSideCollapsed(false); };
  useEffect(() => {
    if (!r) return;
    const h = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') { e.preventDefault(); setFindOpen(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === 'j' || k === 'ArrowRight') onNext?.();
      else if (k === 'k' || k === 'ArrowLeft') onPrev?.();
      else if (k === 'b') bookmark();
      else if (k === 'h') setHlMode((m) => !m);
      else if (k === 'n') { openTab('nb'); setNbSignal((x) => x + 1); }
      else if (['1', '2', '3', '4'].includes(k)) openTab(['short', 'prelims', 'mains', 'nb'][Number(k) - 1]);
      else if (k === 'l') speech.toggle();
      else if (k === 'f') setPrefs({ focus: !prefs.focus });
      else if (k === ']') setPrefs({ fontScale: Math.min(150, fontScale + 10) });
      else if (k === '[') setPrefs({ fontScale: Math.max(80, fontScale - 10) });
      else if (k === 'Escape') { setHlMode(false); setFindOpen(false); setPop(null); speech.stop(); if (!matchMedia(SIDE_BESIDE).matches) setSideCollapsed(true); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [r, onNext, onPrev, bookmark, speech, prefs.focus, setPrefs, fontScale]);

  if (!slug) return <div className="reader-empty muted">No reports for this day yet.</div>;
  if (loading && !r) return <div className="reader"><Loading /></div>;
  if (error) return <div className="reader"><ErrorBox error={error} /></div>;
  const sample = r.dateline === 'Sample report';
  const used = r.mine.highlights.length;

  return (
    <div className="reader-wrap">
      <div className="reader" ref={scrollRef}>
        <button className="edge-nav left" disabled={!prevSlug} onClick={onPrev} title="Previous report (k)" aria-label="Previous report"><Icon name="left" /></button>
        <button className="edge-nav right" disabled={!nextSlug} onClick={onNext} title="Next report (j)" aria-label="Next report"><Icon name="right" /></button>
        <article className="report">
          <div className="report-meta">
            <GsBadge gs={r.gs} /><span className="caps">{r.subject}</span>
            {r.doNotMiss && <span className="must">Must read</span>}
            {r.relPrelims >= 8 && <button className="tag-p" onClick={() => openTab('prelims')}>Prelims</button>}
            {(r.relMains >= 7 || r.mains) && <button className="tag-m" onClick={() => openTab('mains')}>Mains</button>}
            {r.private && <span className="chip xs">Only you</span>}
          </div>
          <h1 className="report-title">{r.title}</h1>
          <div className="report-sub">
            <span className={`src src-${r.source}`}><i className="src-dot" />{srcName(r)}</span>
            <span>{TYPE_LABEL[r.type]}</span>
            <span className="grow" />
            <span className="muted">{fmtLong(r.edition)}</span><span className="muted">{r.minutes} min read</span>
          </div>

          <div className="toolbar">
            <button className={`tb ${r.mine.bookmarked ? 'saved' : ''}`} onClick={bookmark} title="Save (b)"><Icon name="bookmark" />{r.mine.bookmarked ? 'Saved' : 'Save'}</button>
            <button className="tb" onClick={() => { openTab('nb'); setNbSignal((x) => x + 1); }} title="Write a note (n)"><Icon name="note" /> Note</button>
            <button className={`tb ${hlMode ? 'on' : ''}`} onClick={() => setHlMode(!hlMode)} title="Your pen (h)" aria-pressed={hlMode}><Icon name="pen" /> Pen</button>
            <button className={`tb ${speech.on ? 'on' : ''}`} onClick={() => { if (!speech.toggle()) notify('This browser cannot read aloud.'); }} title="Listen (l)">
              <Icon name={speech.on ? (speech.paused ? 'play' : 'pause') : 'headphones'} /> {speech.on ? (speech.paused ? 'Resume' : 'Pause') : 'Listen'}
            </button>
            {speech.on && <>
              <button className="tb" onClick={speech.stop} title="Stop"><Icon name="stop" /></button>
              <select className="tb" value={speech.rate} onChange={(e) => speech.setRate(Number(e.target.value))} aria-label="Reading speed">{[0.8, 1, 1.25, 1.5].map((x) => <option key={x} value={x}>{x}×</option>)}</select>
            </>}
            <button className={`tb ${findOpen ? 'on' : ''}`} onClick={() => setFindOpen(!findOpen)} title="Find (ctrl+f)"><Icon name="find" /> Find</button>
            <span className="tb-group">
              <button className="tb" onClick={() => setPrefs({ fontScale: Math.max(80, fontScale - 10) })} title="Smaller text ([)" aria-label="Smaller text">A−</button>
              <span className="tb plain">{fontScale}%</span>
              <button className="tb" onClick={() => setPrefs({ fontScale: Math.min(150, fontScale + 10) })} title="Larger text (])" aria-label="Larger text">A+</button>
            </span>
            <span className="tb-group">
              <button className="tb" onClick={() => share('whatsapp')} title="Share on WhatsApp"><Icon name="whatsapp" size={17} /></button>
              <button className="tb" onClick={() => share('telegram')} title="Share on Telegram"><Icon name="telegram" size={17} /></button>
              <button className="tb" onClick={() => share('copy')} title="Copy link"><Icon name="link" /></button>
            </span>
          </div>
          {findOpen && <FindBar find={find} setFind={setFind} onClose={() => { setFindOpen(false); setFind({ q: '', cur: 0 }); }} />}
          {hlMode && <div className="hl-hint">Your pen is on. Click a sentence or drag across words to mark it in blue. {used} of 8 marks used. Press Pen again to stop.</div>}
          {sample && <div className="sample-note">Sample report written for this demo, not taken from {srcName(r)}. Real reports arrive with the morning run.</div>}

          {(r.author || r.dateline) && <div className="byline"><span className="avatar sm">{(r.author || 'D')[0]}</span>{[r.author, !sample && r.dateline].filter(Boolean).join(', ')}</div>}
          <div className="ink-key" aria-hidden="true"><span className="k-desk">Marked by the desk</span>{used > 0 && <span className="k-you">Your marks</span>}</div>

          <div onMouseUp={onMouseUp}>
            <Body paragraphs={paragraphs} marks={r.marks} highlights={r.mine.highlights} find={find} hlMode={hlMode} activePara={speech.para}
              onSentence={(pi, text) => addHighlight(text, pi)} fontScale={fontScale} />
          </div>

          <p className="credit">
            {sample ? <>Sample report for the demo. <a href={r.sourceHome} target="_blank" rel="noreferrer">{srcName(r)}</a></>
              : r.uploaded ? <>Source: {srcName(r)}, {fmtLong(r.edition)}{r.page ? `, page ${r.page}` : ''}, from an uploaded copy. Summary, marks and questions by Patrika.{r.private ? ' Only you can see this report.' : ''}</>
                : <>Source: {srcName(r)}, {fmtLong(r.edition)}{r.page ? `, page ${r.page}` : ''}. Summary, marks and questions by Patrika.{' '}
                  <a href={r.sourceUrl || r.sourceHome} target="_blank" rel="noreferrer">Read the original at {srcName(r)}</a></>}
          </p>
          <div className="share-row">
            <span>Share this report</span>
            <button className="tb" onClick={() => share('native')}><Icon name="share" /> Share</button>
            <button className="tb" onClick={() => share('copy')}><Icon name="link" /> Copy link</button>
          </div>
          {r.next && (
            <Link className="next-card" to={`/news/${r.edition}/${r.next.slug}`}>
              <span className="muted small">Next: {srcName(r.next)}, {r.next.read_minutes} min</span>
              <b>{r.next.title}</b>
            </Link>
          )}
        </article>
      </div>
      {!prefs.focus && <SidePanel r={r} tab={tab} setTab={setTab} reload={reload} nbSignal={nbSignal} collapsed={sideCollapsed} setCollapsed={setSideCollapsed} />}
      {pop && (
        <div className="sel-pop" style={{ left: pop.x, top: pop.y }} onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => { addHighlight(pop.text, pop.para); setPop(null); window.getSelection()?.removeAllRanges(); }}><Icon name="pen" /> Mark</button>
          <button onClick={() => { navigator.clipboard?.writeText(pop.text); setPop(null); notify('Copied'); }}>Copy</button>
          <button onClick={() => nav(`/search?q=${encodeURIComponent(pop.text.slice(0, 60))}`)}>Search</button>
          <button onClick={() => setPop(null)} aria-label="Close"><Icon name="x" /></button>
        </div>
      )}
    </div>
  );
}
