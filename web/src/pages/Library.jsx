// Read-side pages: The day in facts, GS papers, topic, case laws/key data/committees/best practices, syllabus, authors, most read, search
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApi, Loading, ErrorBox, GsBadge, SRC, srcName, fmtLong, fmtShort, fmtDay, Rich } from '../lib/util.jsx';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icon.jsx';
import { ReportCard } from './Home.jsx';

export function GoToReport() {
  const { slug } = useParams();
  const nav = useNavigate();
  useEffect(() => { api(`/api/articles/${slug}`).then((a) => nav(`/news/${a.edition}/${a.slug}`, { replace: true })).catch(() => nav('/')); }, [slug, nav]);
  return <Loading />;
}

export function Facts() {
  const { date } = useParams();
  const { data, error, loading } = useApi(`/api/facts/${date || ''}`, [date]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="page narrow facts">
      <div className="print-only brand-print">Patrika IAS, daily digest, {fmtLong(data.edition)}</div>
      <h1 className="page-title">Daily digest</h1>
      <p className="lead">{fmtDay(data.edition)}. Key points from all {data.reports.length} reports on one page. Open a headline to read the full report.</p>
      <div className="row gap no-print"><button className="btn" onClick={() => window.print()}><Icon name="print" /> Print this sheet</button></div>
      {data.reports.map((r) => (
        <section key={r.slug} className="fact-block">
          <Link to={`/news/${r.edition}/${r.slug}`} className="fact-title serif">{r.title}</Link>
          <div className="row gap small"><span className={`src src-${r.source}`}><i className="src-dot" />{srcName(r)}</span><GsBadge gs={r.gs} /><span className="muted">{r.subject}</span></div>
          <ul>{r.inShort.map((l, i) => <li key={i}><Rich text={l} /></li>)}</ul>
        </section>
      ))}
    </div>
  );
}

export function Gs() {
  const { data, loading } = useApi('/api/gs');
  const [paper, setPaper] = useState('GS2');
  if (loading) return <Loading />;
  const p = data.papers.find((x) => x.paper === paper);
  return (
    <div className="page">
      <h1 className="page-title">GS topics</h1>
      <p className="lead">Mains preparation by topic: the past UPSC questions on each, and the points, data, examples and judgments that recent reports add.</p>
      <h3 style={{ marginTop: 6 }}>Recently updated</h3>
      <div className="lately">
        {data.lately.map((t) => <Link key={t.slug} to={`/gs/${t.slug}`} className="lately-item"><GsBadge gs={t.paper} /><b>{t.name}</b><span className="muted small">{t.theme}, {t.points} reports, updated {fmtShort(t.last)}</span></Link>)}
      </div>
      <div className="tabs">{data.papers.map((x) => <button key={x.paper} className={`tab ${paper === x.paper ? 'on' : ''}`} onClick={() => setPaper(x.paper)}>{x.paper}</button>)}</div>
      <p className="muted">{p.title}</p>
      {p.themes.map((th) => (
        <div key={th.theme} className="theme">
          <h3>{th.theme}</h3>
          <div className="topic-grid">{th.topics.map((t) => <Link key={t.slug} to={`/gs/${t.slug}`} className="topic"><b>{t.name}</b><span className="muted small">{t.asked} past questions, {t.points} report points</span></Link>)}</div>
        </div>
      ))}
    </div>
  );
}

export function GsTopic() {
  const { slug } = useParams();
  const { data, error, loading } = useApi(`/api/gs/${slug}`, [slug]);
  const [tab, setTab] = useState('asked');
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const { topic, asked, points, cite } = data;
  return (
    <div className="page">
      <div className="row gap"><GsBadge gs={topic.paper} /><span className="caps muted">{topic.theme}</span></div>
      <h1 className="page-title">{topic.name}</h1>
      <div className="tabs">
        <button className={`tab ${tab === 'asked' ? 'on' : ''}`} onClick={() => setTab('asked')}>Past questions <span className="muted">{asked.length}</span></button>
        <button className={`tab ${tab === 'papers' ? 'on' : ''}`} onClick={() => setTab('papers')}>From recent reports <span className="muted">{points.length}</span></button>
        <button className={`tab ${tab === 'cite' ? 'on' : ''}`} onClick={() => setTab('cite')}>Quotable <span className="muted">{cite.length}</span></button>
      </div>
      {tab === 'asked' && <ol className="mains-list">{asked.map((q) => <li key={q.id}><span className="yr">{q.sample ? 'Sample' : q.year}</span><p className="serif">{q.question}</p><span className="muted small">{q.marks} marks</span></li>)}{!asked.length && <p className="muted">No question on file for this topic yet.</p>}</ol>}
      {tab === 'papers' && <ul className="points">{points.map((p, i) => <li key={i}><Rich text={p.text} /> <Link className="muted small" to={`/r/${p.slug}`}>{p.source}, {fmtShort(p.edition)}</Link></li>)}</ul>}
      {tab === 'cite' && <div className="ent-grid">{cite.map((e) => <div key={e.id} className="ent-card"><div className="eyebrow">{e.kind.replace('_', ' ')}</div><b>{e.name}</b>{e.year && <span className="muted"> {e.year}</span>}<ul>{e.points.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}</div>}
    </div>
  );
}

const ENT = {
  case_law: { title: 'Case laws', blurb: (n, c) => `${n} judgments, cited ${c} times across reports. Filter by court or subject.`, courts: true },
  key_data: { title: 'Data to quote', blurb: (n) => `${n} figures, each with its source, ready to use in an answer.` },
  committee: { title: 'Committees', blurb: (n) => `${n} committees and commissions, with what each said or did.` },
  best_practice: { title: 'Best practices', blurb: (n) => `${n} examples of what a State, a city or a country does well.` },
};
export function Entities({ kind }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [court, setCourt] = useState('');
  const qs = new URLSearchParams({ ...(q && { q }), ...(group && { group }), ...(court && { court }) });
  const { data, loading } = useApi(`/api/entities/${kind}?${qs}`, [kind, q, group, court]);
  const cfg = ENT[kind];
  const groups = {};
  for (const e of data?.items || []) (groups[`${e.gs_paper}|${e.subject_group}`] ||= []).push(e);
  const cites = (data?.items || []).reduce((a, e) => a + e.cites, 0);
  return (
    <div className="page">
      <h1 className="page-title">{cfg.title}</h1>
      {data && <p className="lead">{cfg.blurb(data.total, cites)}</p>}
      <div className="row gap wrap">
        <input className="grow" placeholder={`Search the ${cfg.title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        {cfg.courts && <select value={court} onChange={(e) => setCourt(e.target.value)}><option value="">All courts</option><option>Supreme Court</option><option>High Court</option></select>}
      </div>
      <div className="chips wrap">
        <button className={`chip ${!group ? 'on' : ''}`} onClick={() => setGroup('')}>All</button>
        {(data?.facets || []).map((f) => <button key={f.g} className={`chip ${group === f.g ? 'on' : ''}`} onClick={() => setGroup(f.g)}>{f.g} <b>{f.n}</b></button>)}
      </div>
      {loading ? <Loading /> : Object.entries(groups).map(([k, items]) => {
        const [paper, g] = k.split('|');
        return (
          <section key={k} className="ent-section">
            <h3><GsBadge gs={paper} /> {g} <span className="muted">{items.length}</span></h3>
            <div className="ent-grid">
              {items.map((e) => (
                <div key={e.id} className="ent-card">
                  {kind === 'key_data' ? (<><div className="eyebrow">{e.meta || 'Figure without a named source'}{e.year ? `, ${e.year}` : ''}</div><b>{e.name}</b></>)
                    : (<><div className="eyebrow">{[e.meta, e.year].filter(Boolean).join(', ')}</div><b>{e.name}</b><ul>{e.points.map((p, i) => <li key={i}>{p}</li>)}</ul></>)}
                  <div className="ent-from">
                    <span className="muted small">{e.reports.length > 1 ? `Cited in ${e.reports.length} reports` : 'From'}</span>
                    {e.reports.slice(0, 4).map((r) => <Link key={r.slug} to={`/r/${r.slug}`}>{r.title} <span className="muted small">{r.sourceName}, {fmtShort(r.edition)}</span></Link>)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {data && !data.items.length && <p className="muted">Nothing yet. These fill up as reports are read in.</p>}
    </div>
  );
}

export function Syllabus() {
  const { data, loading } = useApi('/api/syllabus');
  if (loading) return <Loading />;
  return (
    <div className="page">
      <h1 className="page-title">UPSC Mains syllabus</h1>
      <p className="lead">Every report is linked to the syllabus points it covers. Open a tag to see all its reports.</p>
      {data.map((p) => (
        <section key={p.paper} className="syl">
          <h2><GsBadge gs={p.paper} /> {p.title}</h2>
          {p.points.map((pt, i) => (
            <div key={i} className="syl-pt">
              <p>{pt.text}</p>
              <div className="tags">{pt.tags.map((t) => <Link key={t.slug} to={`/syllabus/${t.slug}`} className={`tag ${t.n ? '' : 'ghost'}`}>{t.name}{t.n ? <b> {t.n}</b> : ''}</Link>)}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export function SyllabusTag() {
  const { tag } = useParams();
  const { data, loading } = useApi(`/api/syllabus/${tag}`, [tag]);
  const { summary } = useApp();
  if (loading) return <Loading />;
  return (
    <div className="page">
      <div className="row gap"><GsBadge gs={data.tag?.paper} /><Link to="/syllabus" className="muted">Syllabus</Link></div>
      <h1 className="page-title">{data.tag?.name || tag}</h1>
      <p className="lead">{data.reports.length} reports</p>
      <div className="card-grid">{data.reports.map((a) => <ReportCard key={a.slug} a={a} read={summary.readSlugs.includes(a.slug)} />)}</div>
    </div>
  );
}

export function Writers() {
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('count');
  const [q, setQ] = useState('');
  const { data, loading } = useApi(`/api/writers?sort=${sort}${source ? `&source=${source}` : ''}`, [sort, source]);
  const all = useApi('/api/writers');
  const list = (data || []).filter((w) => w.author.toLowerCase().includes(q.toLowerCase()));
  const cnt = (s) => (all.data || []).filter((w) => !s || w.source === s).length;
  return (
    <div className="page">
      <h1 className="page-title">Columnists</h1>
      <div className="row gap wrap">
        <input placeholder="A name" value={q} onChange={(e) => setQ(e.target.value)} />
        {[['', 'All'], ['TH', 'The Hindu'], ['IE', 'Indian Express']].map(([k, l]) => <button key={k} className={`chip ${source === k ? 'on' : ''}`} onClick={() => setSource(k)}>{l} <b>{cnt(k)}</b></button>)}
        <span className="grow" />
        <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="count">Most columns</option><option value="recent">Most recent</option><option value="name">Name, A to Z</option></select>
      </div>
      {loading ? <Loading /> : (
        <div className="writer-grid">
          {list.map((w) => (
            <Link key={w.author} to={`/writers/${encodeURIComponent(w.author)}`} className="writer">
              <span className="avatar">{w.author.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
              <div><b>{w.author}</b><div className="muted small">{w.sourceName}</div><div className="small">{w.n} piece{w.n > 1 ? 's' : ''}, latest {fmtShort(w.latest)}</div></div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
export function Writer() {
  const { name } = useParams();
  const { data, loading } = useApi(`/api/writers/${encodeURIComponent(name)}`, [name]);
  if (loading) return <Loading />;
  return <div className="page"><Link to="/writers" className="muted">Authors</Link><h1 className="page-title">{name}</h1><p className="lead">{data.length} pieces</p><div className="card-grid">{data.map((a) => <ReportCard key={a.slug} a={a} />)}</div></div>;
}

export function Top() {
  const { kind = 'most-read' } = useParams();
  const [sp, setSp] = useSearchParams();
  const t = sp.get('t') || 'week';
  const [src, setSrc] = useState('');
  const { data, loading } = useApi(`/api/top/${kind}?t=${t}`, [kind, t]);
  const list = (data || []).filter((a) => !src || a.source === src);
  const label = { day: 'Today', week: 'Past week', month: 'Past month', all: 'All time' };
  return (
    <div className="page">
      <div className="row gap"><h1 className="page-title">{kind === 'do-not-miss' ? 'Must read' : 'Most read'}</h1><span className="muted">{label[t]}</span></div>
      <div className="row gap wrap">
        {Object.entries(label).filter(([k]) => kind !== 'do-not-miss' || k !== 'day').map(([k, l]) => <button key={k} className={`chip ${t === k ? 'on' : ''}`} onClick={() => setSp({ t: k })}>{l}</button>)}
        <span className="grow" />
        {['', 'TH', 'IE', 'PIB'].map((s) => <button key={s} className={`chip ${src === s ? 'on' : ''}`} onClick={() => setSrc(s)}>{s || 'All'} <b>{(data || []).filter((a) => !s || a.source === s).length}</b></button>)}
      </div>
      {loading ? <Loading /> : <div className="card-grid">{list.map((a) => <ReportCard key={a.slug} a={a} />)}</div>}
    </div>
  );
}

export function Search() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') || '';
  const [input, setInput] = useState(q);
  const [f, setF] = useState({ source: '', gs: '', type: '' });
  useEffect(() => setInput(q), [q]);
  const params = new URLSearchParams({ q, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const { data, loading } = useApi(`/api/search?${params}`, [params.toString()]);
  const byDay = {};
  for (const a of data?.results || []) (byDay[a.edition] ||= []).push(a);
  return (
    <div className="page narrow">
      <h1 className="page-title">Search the archive</h1>
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); setSp({ q: input }); }}>
        <input className="grow big" autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Search reports, schemes, judgments…" /><button className="btn btn-yellow">Search</button>
      </form>
      {data?.stats && <p className="muted small">Archive: {data.stats.n.toLocaleString()} reports across {data.stats.d} days since {fmtLong(data.stats.f)}</p>}
      <div className="row gap wrap">
        <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="">All papers</option><option value="TH">The Hindu</option><option value="IE">Indian Express</option><option value="PIB">PIB</option></select>
        <select value={f.gs} onChange={(e) => setF({ ...f, gs: e.target.value })}><option value="">All GS papers</option>{['GS1', 'GS2', 'GS3', 'GS4'].map((g) => <option key={g}>{g}</option>)}</select>
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">All kinds</option><option value="news">News</option><option value="explained">Explained</option><option value="editorial">Editorials</option></select>
      </div>
      {loading ? <Loading /> : q && <p><b>{data.results.length}</b> reports</p>}
      {Object.entries(byDay).map(([d, items]) => (
        <section key={d} className="search-day">
          <div className="eyebrow">{fmtDay(d)}</div>
          {items.map((a) => (
            <Link key={a.slug} to={`/news/${a.edition}/${a.slug}`} className="search-hit">
              <b className="serif">{a.title}</b>
              <p className="muted">{a.summary}</p>
              <div className="row gap small"><span className={`src src-${a.source}`}><i className="src-dot" />{srcName(a)}</span><GsBadge gs={a.gs} /><span className="muted">{a.subject}</span></div>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
