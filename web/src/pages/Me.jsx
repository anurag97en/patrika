// My notes, Saved, Account, and the small static pages
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApi, Loading, GsBadge, SRC, srcName, fmtShort, download } from '../lib/util.jsx';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icon.jsx';
import { ReportCard } from './Home.jsx';

function SignInNudge({ what }) {
  const { user } = useApp();
  if (user && !user.isGuest) return null;
  return <div className="sample-note">This is stored in this browser only. <Link to="/account" className="ul">Sign in</Link> to have {what} on every device.</div>;
}

export function Notes() {
  const { data, loading, reload } = useApi('/api/me/notes');
  const [q, setQ] = useState('');
  const [paper, setPaper] = useState('');
  if (loading) return <Loading />;
  const rows = (data || []).filter((n) => (!paper || n.gs_paper === paper) && (!q || (n.text || '').toLowerCase().includes(q.toLowerCase()) || n.title.toLowerCase().includes(q.toLowerCase())));
  const tree = {};
  for (const n of rows) ((tree[n.gs_paper] ||= {})[n.subject] ||= []).push(n);
  const md = () => Object.entries(tree).map(([p, subs]) => `# ${p}\n\n` + Object.entries(subs).map(([s, ns]) => `## ${s}\n\n` + ns.map((n) => `- ${n.text || '(drawing)'}${n.kind ? ` [${n.kind}]` : ''} — _${n.title}, ${n.edition}_`).join('\n')).join('\n\n')).join('\n\n');
  const del = async (id) => { await api.del(`/api/notes/${id}`); reload(); };
  return (
    <div className="page">
      <h1 className="page-title">My notes</h1>
      <p className="lead">Lines you save from a report and the notes you write gather here, sorted by GS paper and subject.</p>
      <SignInNudge what="your notes" />
      <div className="row gap wrap no-print">
        <input placeholder="Search your notes" value={q} onChange={(e) => setQ(e.target.value)} />
        {['', 'GS1', 'GS2', 'GS3', 'GS4'].map((p) => <button key={p} className={`chip ${paper === p ? 'on' : ''}`} onClick={() => setPaper(p)}>{p || 'All'}</button>)}
        <span className="grow" />
        <button className="btn" onClick={() => download('my-notes.md', md(), 'text/markdown')}><Icon name="download" /> Download as a file</button>
        <button className="btn" onClick={() => window.print()}><Icon name="print" /> Print</button>
      </div>
      {!data.length && <p className="muted">No notes yet. In any report, save a line from Key points, Prelims or Mains, or write under My notes.</p>}
      {data.length > 0 && !rows.length && <p className="muted">No note matches that. Try a shorter word, or clear the filter.</p>}
      {Object.entries(tree).map(([p, subs]) => (
        <section key={p} className="notes-paper">
          <h2><GsBadge gs={p} /> {p}</h2>
          {Object.entries(subs).map(([s, ns]) => (
            <div key={s} className="notes-sub">
              <h3>{s}</h3>
              <ul>{ns.map((n) => (
                <li key={n.id}>
                  {n.text && <div className="note-text">{n.text}</div>}
                  {n.drawing && <img className="note-drawing" src={n.drawing} alt="Your drawing" />}
                  <div className="row gap small">
                    {n.kind && <span className="chip xs on">{n.kind}</span>}
                    <span className="chip xs">{n.origin === 'inshort' ? 'Saved line' : 'Note'}</span>
                    <Link to={`/r/${n.slug}`} className="muted">{n.title}, {srcName(n)}, {fmtShort(n.edition)}</Link>
                    <span className="grow" /><button className="icon-btn no-print" onClick={() => del(n.id)}><Icon name="trash" /></button>
                  </div>
                </li>
              ))}</ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export function Saved() {
  const { data, loading } = useApi('/api/me/kept');
  const [tab, setTab] = useState('reports');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  if (loading) return <Loading />;
  const hlSlugs = new Set(data.highlights.map((h) => h.slug));
  const reports = data.reports.filter((r) => (filter === 'all' || (filter === 'highlighted' ? hlSlugs.has(r.slug) : true)) && r.title.toLowerCase().includes(q.toLowerCase()));
  const hls = data.highlights.filter((h) => (h.text + h.title).toLowerCase().includes(q.toLowerCase()));
  const asMd = () => `# Saved\n\n## Reports\n\n${data.reports.map((r) => `- [${r.title}](${location.origin}/news/${r.edition}/${r.slug}) — ${srcName(r)}, ${r.edition}`).join('\n')}\n\n## Highlights\n\n${data.highlights.map((h) => `> ${h.text}\n\n— ${h.title}${h.purpose ? ` [${h.purpose}]` : ''}${h.note ? `\n\nNote: ${h.note}` : ''}`).join('\n\n')}\n`;
  return (
    <div className="page">
      <h1 className="page-title">Saved</h1>
      <SignInNudge what="it" />
      <div className="row gap wrap no-print">
        <input placeholder="Search what you saved" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="grow" />
        <button className="btn" onClick={() => download('kept.md', asMd(), 'text/markdown')}>Download as Markdown</button>
        <button className="btn" onClick={() => download('kept.json', JSON.stringify(data, null, 2), 'application/json')}>as JSON</button>
        <button className="btn" onClick={() => window.print()}><Icon name="print" /> Print</button>
      </div>
      <div className="tabs">
        <button className={`tab ${tab === 'reports' ? 'on' : ''}`} onClick={() => setTab('reports')}>Reports <span className="muted">{data.reports.length}</span></button>
        <button className={`tab ${tab === 'hl' ? 'on' : ''}`} onClick={() => setTab('hl')}>Your marks <span className="muted">{data.highlights.length}</span></button>
        <Link className="tab" to="/notes">My notes</Link>
      </div>
      {tab === 'reports' ? (
        <>
          <div className="chips">{[['all', 'All'], ['bookmarked', 'Saved reports'], ['highlighted', 'With your marks']].map(([k, l]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}</div>
          {!reports.length && <p className="muted">Nothing saved yet. Press Save on a report, or mark lines with your pen.</p>}
          <div className="card-grid">{reports.map((a) => <ReportCard key={a.slug} a={a} />)}</div>
        </>
      ) : (
        <>
          <button className="btn ghost no-print" onClick={() => { navigator.clipboard?.writeText(hls.map((h) => `“${h.text}” — ${h.title}`).join('\n\n')); }}>Copy these</button>
          <ul className="hl-list wide">{hls.map((h) => <li key={h.id}><blockquote>{h.text}</blockquote><div className="row gap small">{h.purpose && <span className="chip xs on">{h.purpose}</span>}<Link to={`/r/${h.slug}`} className="muted">{h.title}</Link></div>{h.note && <p className="small">{h.note}</p>}</li>)}</ul>
        </>
      )}
    </div>
  );
}

export function Account() {
  const { user, auth, summary, notify } = useApp();
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', name: '' });
  const [err, setErr] = useState(null);
  const nav = useNavigate();
  if (user && !user.isGuest) return (
    <div className="page narrow">
      <h1 className="page-title">{user.name}</h1>
      <p className="muted">{user.email}, {user.plan} plan</p>
      <div className="stats"><div><b>{summary.streak}</b>days in a row</div><div><b>{summary.readSlugs.length}</b>reports read</div><div><b>{summary.bookmarks.length}</b>kept</div></div>
      <div className="row gap"><Link className="btn" to="/notes">My notes</Link><Link className="btn" to="/saved">Saved</Link><Link className="btn" to="/mains/answers">My answers</Link><button className="btn ghost" onClick={auth.logout}>Sign out</button></div>
    </div>
  );
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    try { mode === 'login' ? await auth.login(f.email, f.password) : await auth.register(f.email, f.password, f.name); notify('Signed in. Your guest notes and marks are now in your account.'); nav('/'); }
    catch (x) { setErr(x.message); }
  };
  return (
    <div className="page narrow">
      <h1 className="page-title">{mode === 'login' ? 'Sign in' : 'Make a free account'}</h1>
      <p className="lead">Sign in to keep your notes, marks and answers on every device. Anything you saved as a guest moves to your account.</p>
      <form className="form" onSubmit={submit}>
        {mode === 'register' && <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
        <label>Email<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<input type="password" required minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <p className="err">{err}</p>}
        <button className="btn btn-yellow">{mode === 'login' ? 'Sign in' : 'Make my account'}</button>
      </form>
      <button className="ul" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'New here? Make a free account' : 'Have an account? Sign in'}</button>
    </div>
  );
}

const PLANS = [
  { name: 'Free', price: '₹0', items: ['Every report of the day, marked', 'Key points, Prelims and Mains angles', 'Daily quiz', 'Notes and marks in this browser'] },
  { name: 'Quarter', price: '₹299', items: ['Everything in Free', 'Notes, marks and answers on every device', 'All previous papers with explanations', 'Answer writing with feedback', 'Sunday mock with rank'] },
  { name: 'Year', price: '₹899', best: true, items: ['Everything in Quarter', 'Full archive search', 'Study groups and live rooms', 'Upload papers and Telegram channels'] },
];
export function Pricing() {
  return (
    <div className="page">
      <h1 className="page-title">Pricing</h1>
      <p className="lead">Pick a plan. Payments are not wired in this build: connect Razorpay or Stripe in <code>server/src/routes</code>.</p>
      <div className="plans">{PLANS.map((p) => <div key={p.name} className={`card plan ${p.best ? 'best' : ''}`}>{p.best && <span className="chip xs on">Best value</span>}<h3>{p.name}</h3><div className="price">{p.price}</div><ul>{p.items.map((i) => <li key={i}><Icon name="check" size={14} /> {i}</li>)}</ul></div>)}</div>
    </div>
  );
}

const UPDATES = [
  ['Prelims and Mains desks', 'Every report now carries a Prelims angle (what is in the news, facts to remember) and a Mains angle (the issue, both sides, a way forward and a practice question).'],
  ['Answer writing', 'Write a Mains answer, typed or handwritten, and get marked feedback on structure, coverage and evidence.'],
  ['Upload a paper', 'Add any newspaper as a PDF or as photos of its pages.'],
  ['Telegram channels', 'Bring in posts, links and e-papers from channels you follow.'],
  ['Live quiz and Sunday mock', 'Timed practice against partners, friends, and everyone on Sunday.'],
];
export function Updates() {
  return <div className="page narrow"><h1 className="page-title">Updates</h1><ul className="updates">{UPDATES.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ul></div>;
}

export function Ideas({ kind = 'idea' }) {
  const { data, reload } = useApi(`/api/ideas?kind=${kind}`, [kind]);
  const [text, setText] = useState('');
  const { notify } = useApp();
  const send = async (e) => { e.preventDefault(); try { await api.post('/api/ideas', { text, kind }); setText(''); notify('Thank you. It has reached us.'); reload(); } catch (x) { notify(x.message); } };
  return (
    <div className="page narrow">
      <h1 className="page-title">{kind === 'idea' ? 'Ideas' : 'Help'}</h1>
      <p className="lead">{kind === 'idea' ? 'Tell us what would help you read or revise better. Vote for the ideas you want too.' : 'Tell us what went wrong, on which page, and on which device.'}</p>
      <form onSubmit={send} className="form"><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'idea' ? 'Your idea' : 'What happened'} /><button className="btn btn-yellow">Send</button></form>
      {kind === 'idea' && <ul className="ideas">{(data || []).map((i) => <li key={i.id}><button className="vote" onClick={async () => { await api.post(`/api/ideas/${i.id}/vote`); reload(); }}>▲ {i.votes}</button><span>{i.text}</span></li>)}</ul>}
    </div>
  );
}

export function About() {
  return (
    <div className="page narrow">
      <h1 className="page-title">About</h1>
      <p>Each morning Patrika reads The Hindu, the Indian Express and PIB, keeps what matters for the Civil Services examination, and prepares every report for both stages: key points and facts for Prelims, the issue and its arguments for Mains, and practice questions for both.</p>
      <p>The reporting belongs to each paper, and every report links to its source. You can add other papers yourself, by upload or from Telegram.</p>
      <div className="maker">
        <span className="avatar">AV</span>
        <div><b>Made by Anurag Verma</b><div className="muted">BPSC 70th (LEO)</div></div>
      </div>
    </div>
  );
}
