import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi, Loading, ErrorBox, GsBadge, srcName, dow, addDays, fmtLong, fmtShort } from '../lib/util.jsx';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icon.jsx';
import Reader from '../components/Reader.jsx';

const BUSY = ['uploading', 'queued', 'parsing', 'publishing'];
const LIVE_MS = 3000;      // while an upload is being read or added
const IDLE_MS = 60000;     // otherwise: morning run, Telegram channels, other tabs

/** Your uploads that have not reached the edition yet: being added (with progress) or waiting for your check. */
function UploadNotes({ uploads }) {
  if (!uploads?.length) return null;
  return (
    <div className="up-notes">
      {uploads.map((u) => {
        const busy = BUSY.includes(u.status), failed = u.status === 'error';
        return (
          <Link key={u.id} to={`/upload/${u.id}`} className={`up-note ${busy ? 'busy' : failed ? 'failed' : 'wait'}`}>
            {busy ? <span className="spinner" /> : <Icon name={failed ? 'x' : 'upload'} size={16} />}
            <span className="up-text">
              <b>{busy ? `Adding ${u.paperName}` : failed ? `${u.paperName} could not be added` : `${u.paperName}: ${u.count} pieces waiting`}</b>
              <span>{busy ? (u.progress || 'Working…') : failed ? (u.error || 'Something went wrong.') : u.status === 'needs-ocr' ? 'The photos need reading in your browser. Open to read them.' : 'Nothing is added until you check the pieces. Open to check and add them.'}</span>
            </span>
            {!busy && <span className={`btn sm ${failed ? '' : 'btn-primary'}`}>{failed ? 'Open' : u.status === 'needs-ocr' ? 'Read' : 'Check and add'}</span>}
          </Link>
        );
      })}
    </div>
  );
}

export function ReportCard({ a, active, read, to, lens = 'all' }) {
  return (
    <Link to={to || `/news/${a.edition}/${a.slug}`} className={`rcard ${active ? 'active' : ''} ${read ? 'read' : ''}`}>
      <div className="rc-top">
        <span className={`src src-${a.source}`}><i className="src-dot" />{srcName(a)}</span>
        <GsBadge gs={a.gs} /><span className="rc-subj">{a.subject}</span>
        <span className="muted small">{a.minutes} min</span>
      </div>
      <div className="rc-body">
        <div>
          <div className="rc-title">{a.shortTitle || a.title}</div>
          {lens === 'mains' && a.issue ? <div className="rc-issue">{a.issue}</div> : a.kicker && <div className="rc-kicker">{a.kicker}</div>}
          {lens === 'prelims' && a.inNews?.length > 0 && <div className="rc-news">{a.inNews.map((n) => <span key={n}>{n}</span>)}</div>}
        </div>
        {a.image && <img src={a.image} alt="" loading="lazy" />}
      </div>
      <div className="rc-foot">
        {a.doNotMiss && <span className="must">Must read</span>}
        {a.relPrelims >= 8 && <span className="tag-p">Prelims</span>}
        {(a.relMains >= 7 || a.mains) && <span className="tag-m">Mains</span>}
        {a.private && <span className="chip xs">Only you</span>}
        {a.sample && <span className="chip xs" title="Written for the demo; real reports come from the morning run and your uploads">Sample</span>}
        <span className="grow" />
        {read ? <span className="muted small">Read</span> : a.reads > 0 && <span className="reads">{a.reads} reads</span>}
      </div>
    </Link>
  );
}

function WeekStrip({ edition, latest }) {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(addDays(latest, -i));
  return (
    <nav className="week" aria-label="This week’s editions">
      {days.map((d) => (
        <Link key={d} to={d === latest ? '/' : `/e/${d}`} className={`wk ${d === edition ? 'on' : ''}`} aria-current={d === edition ? 'date' : undefined}>
          <span>{dow(d).slice(0, 1) + dow(d).slice(1).toLowerCase()}</span><b>{Number(d.slice(8))}</b>
        </Link>
      ))}
    </nav>
  );
}

export default function Home() {
  const { date, slug } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { summary, prefs, setPrefs, notify } = useApp();
  const { key: navKey } = useLocation();
  // fetched afresh on every visit, on every click of Home (a new navigation key), when you come back to the tab, and
  // on a timer: every few seconds while one of your uploads is being added (its reports appear one by one), else every minute
  const { data, error, loading, reload } = useApi(`/api/edition${date ? '/' + date : ''}`, [date, slug ? null : navKey]);
  const busy = (data?.uploads || []).some((u) => BUSY.includes(u.status));
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', back);
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, busy ? LIVE_MS : IDLE_MS);
    return () => { document.removeEventListener('visibilitychange', back); clearInterval(t); };
  }, [reload, busy]);
  // say so when an upload that was being added has finished
  const seen = useRef(new Map());
  useEffect(() => {
    const now = new Map((data?.uploads || []).map((u) => [u.id, u]));
    for (const [id, u] of seen.current) if (BUSY.includes(u.status) && !now.has(id)) notify(`${u.paperName} is in the edition of ${fmtLong(u.edition)}.`);
    seen.current = now;
  }, [data, notify]);

  const src = sp.get('src') || 'all';
  const tab = sp.get('tab') || 'all';
  const gs = sp.get('gs') || '';
  const lens = sp.get('lens') || 'all';
  const setParam = (k, v) => { const n = new URLSearchParams(sp); v && v !== 'all' ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };

  const list = useMemo(() => {
    let a = data?.articles || [];
    if (gs) a = a.filter((x) => x.gs === gs);
    const srcCounts = { all: a.length };
    const srcList = [['all', 'All']];
    for (const x of a) { if (!(x.source in srcCounts)) { srcCounts[x.source] = 0; srcList.push([x.source, x.source]); } srcCounts[x.source]++; }
    const bySrc = src === 'all' ? a : a.filter((x) => x.source === src);
    const counts = { all: bySrc.length, must: bySrc.filter((x) => x.doNotMiss).length, explained: bySrc.filter((x) => x.type === 'explained').length, editorial: bySrc.filter((x) => x.type === 'editorial').length };
    let shown = bySrc.filter((x) => tab === 'all' || (tab === 'must' && x.doNotMiss) || x.type === tab);
    if (lens === 'prelims') shown = [...shown].sort((x, y) => y.relPrelims - x.relPrelims);
    if (lens === 'mains') shown = [...shown].sort((x, y) => y.relMains - x.relMains);
    return { shown, counts, srcCounts, srcList };
  }, [data, src, tab, gs, lens]);

  // With no report in the address, the first one opens. Keep it open when the list refreshes and new reports arrive
  // above it, so the page does not switch under the reader; a fresh visit to Home starts again at the top.
  const [pinned, setPinned] = useState(null);
  useEffect(() => setPinned(null), [navKey, date]);
  const current = slug || (pinned && list.shown.some((x) => x.slug === pinned) ? pinned : list.shown[0]?.slug);
  useEffect(() => { if (!slug && current) setPinned(current); }, [slug, current]);
  const idx = list.shown.findIndex((x) => x.slug === current);
  const go = (i) => { const a = list.shown[i]; if (a) nav(`/news/${a.edition}/${a.slug}?${sp}`); };
  useEffect(() => { if (slug) document.querySelector('.rcard.active')?.scrollIntoView({ block: 'nearest' }); }, [slug]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!data.articles.length) return (
    <div className="pad home-empty">
      <UploadNotes uploads={data.uploads} />
      <h2 className="serif">No reports for {fmtLong(data.edition)} yet</h2>
      <p className="muted">The morning run fills this page. Run <code>npm run ingest</code> on the server, or upload a paper.</p>
      <Link className="btn btn-primary" to="/upload">Upload a paper</Link>
    </div>
  );
  const stale = !date && data.edition !== data.today;

  return (
    <div className={`home ${prefs.focus ? 'focus' : ''} ${prefs.listCollapsed ? 'list-collapsed' : ''}`}>
      {!prefs.focus && !prefs.listCollapsed && (
        <section className="list" aria-label="Reports of the day">
          <UploadNotes uploads={data.uploads} />
          <WeekStrip edition={data.edition} latest={data.latest} />
          {stale && <p className="stale-note">Nothing for today, {fmtShort(data.today)}, yet. Showing the latest edition, {fmtLong(data.edition)}. <Link className="ul" to="/upload">Upload today’s paper</Link></p>}
          <div className="lens">
            <div className="seg" role="group" aria-label="Read for">
              {[['all', 'All', ''], ['prelims', 'Prelims', 'prelims'], ['mains', 'Mains', 'mains']].map(([k, l, c]) => (
                <button key={k} className={`${lens === k ? 'on' : ''} ${c}`} aria-pressed={lens === k} onClick={() => setParam('lens', k)}>{l}</button>
              ))}
            </div>
          </div>
          <div className="today-links">
            <div className="tl quiz">
              <b>Daily quiz</b><span>{data.quiz.count} questions from today</span>
              <span className="row"><Link className="ul" to={`/quiz?on=${data.edition}&m=practice`}>Practise</Link><Link className="ul" to={`/quiz?on=${data.edition}&m=test`}>Take a test</Link></span>
            </div>
            {lens === 'mains'
              ? <Link className="tl digest" to="/mains"><b>Mains desk</b><span>Issues and today’s answer</span></Link>
              : lens === 'prelims'
                ? <Link className="tl digest" to="/prelims"><b>Prelims desk</b><span>Today’s facts in the news</span></Link>
                : <Link className="tl digest" to={`/facts/${data.edition}`}><b>Daily digest</b><span>All {data.articles.length} reports’ key points</span></Link>}
          </div>
          <div className="row gap wrap">
            <select value={gs} onChange={(e) => setParam('gs', e.target.value)} aria-label="GS paper" style={{ padding: '3px 8px' }}>
              <option value="">All GS papers</option>{['GS1', 'GS2', 'GS3', 'GS4'].map((g) => <option key={g}>{g}</option>)}
            </select>
            <div className="chips" style={{ margin: 0 }}>
              {list.srcList.map(([k, l]) => (
                <button key={k} title={k === 'all' ? 'All sources' : srcName(data.articles.find((x) => x.source === k))} className={`chip ${src === k ? 'on' : ''}`} onClick={() => setParam('src', k)}>
                  {k !== 'all' && <i className={`src-dot src-${k}`} />}{l} <b>{list.srcCounts[k]}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="tabs">
            {[['all', 'All'], ['must', 'Must read'], ['explained', 'Explained'], ['editorial', 'Editorials']].map(([k, l]) => (
              <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setParam('tab', k)}>{l} <span className="n">{list.counts[k]}</span></button>
            ))}
          </div>
          <div className="cards">
            {list.shown.map((a) => <ReportCard key={a.slug} a={a} lens={lens} active={a.slug === current} read={summary.readSlugs.includes(a.slug)} to={`/news/${a.edition}/${a.slug}?${sp}`} />)}
            {!list.shown.length && <p className="muted pad">No report matches these filters. Clear a filter to see more.</p>}
          </div>
          <div className="edition-nav">
            {data.prev ? <Link className="ul" to={`/e/${data.prev}`}>Previous day, {fmtShort(data.prev)}</Link> : <span />}
            {data.next && <Link className="ul" to={data.next === data.latest ? '/' : `/e/${data.next}`}>Next day, {fmtShort(data.next)}</Link>}
          </div>
        </section>
      )}
      {!prefs.focus && <button className="list-toggle" onClick={() => setPrefs({ listCollapsed: !prefs.listCollapsed })} title={prefs.listCollapsed ? 'Show the list' : 'Hide the list'}><Icon name="panel" size={14} /></button>}
      <Reader slug={current} onPrev={() => go(idx - 1)} onNext={() => go(idx + 1)} prevSlug={list.shown[idx - 1]?.slug} nextSlug={list.shown[idx + 1]?.slug} />
    </div>
  );
}
