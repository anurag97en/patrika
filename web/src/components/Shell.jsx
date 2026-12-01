import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import { istToday, fmtDay } from '../lib/util.jsx';
import { api } from '../lib/api.js';
import { Icon } from './Icon.jsx';
import KeysDialog from './KeysDialog.jsx';

const NAV = [
  ['Read', '', [
    ['/', 'Today', 'home', { end: true }], ['/facts', 'Daily digest', 'lines'], ['/search', 'Search', 'search'],
    ['/top/most-read', 'Most read', 'flame'], ['/saved', 'Saved', 'bookmark'], ['/notes', 'My notes', 'note'],
  ]],
  ['Prelims', 'prelims', [
    ['/prelims', 'Prelims desk', 'target'], ['/quiz', 'Daily quiz', 'list'], ['/pyq', 'Previous papers', 'doc'],
    ['/play', 'Live quiz', 'users'], ['/quizathon', 'Sunday mock', 'clock'],
  ]],
  ['Mains', 'mains', [
    ['/mains', 'Mains desk', 'pen'], ['/mains/write', 'Answer writing', 'type'], ['/gs', 'GS topics', 'layers'],
    ['/case-law', 'Case laws', 'scale'], ['/key-data', 'Data to quote', 'chart'], ['/committees', 'Committees', 'users'],
    ['/best-practices', 'Best practices', 'check'], ['/syllabus', 'Syllabus', 'lines'], ['/writers', 'Columnists', 'user'],
  ]],
  ['Bring in news', '', [
    ['/upload', 'Upload a paper', 'upload'], ['/telegram', 'Telegram channels', 'telegram'],
  ]],
];

function Sidebar({ onNavigate }) {
  const today = istToday();
  const { user } = useApp();
  return (
    <aside className="sidebar" aria-label="Sections">
      <div className="sb-head">
        <Link to="/" className="wordmark" onClick={onNavigate}><i className="tape" /><b>Patrika</b><span>IAS</span></Link>
        <div className="sb-date"><b>{fmtDay(today).split(',')[0]}</b>, {fmtDay(today).split(', ')[1]}</div>
      </div>
      {NAV.map(([title, cls, links]) => (
        <nav className="sb-group" key={title}>
          <span>{title}</span>
          {links.map(([to, label, icon, opt]) => (
            <NavLink key={to} to={to} end={opt?.end || to === '/mains'} onClick={onNavigate} className={({ isActive }) => `sb-link ${cls} ${isActive ? 'active' : ''}`}>
              <Icon name={icon} size={icon === 'telegram' ? 16 : 16} />{label}
            </NavLink>
          ))}
        </nav>
      ))}
      {user?.isAdmin && (
        <nav className="sb-group"><span>Desk</span>
          <NavLink to="/desk" onClick={onNavigate} className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`}><Icon name="layers" size={16} />Run the news</NavLink>
        </nav>
      )}
      <div className="sb-foot">
        <Link to="/pricing">Plans</Link><Link to="/updates">Updates</Link><Link to="/ideas">Ideas</Link><Link to="/help">Help</Link><Link to="/about">About</Link>
      </div>
      <Link to="/about" className="sb-credit" onClick={onNavigate}>Made by <b>Anurag Verma</b><span>BPSC 70th (LEO)</span></Link>
    </aside>
  );
}

function TopBar({ onMenu }) {
  const { user, summary, prefs, setPrefs, setKeysOpen, notify } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const dateRef = useRef(null);
  const themes = ['system', 'light', 'dark'];
  const saveOffline = async () => {
    notify('Saving today’s edition for offline reading…');
    try {
      const ed = await api('/api/edition');
      await Promise.all([api(`/api/facts/${ed.edition}`), api(`/api/quiz/daily/${ed.edition}`), api(`/api/prelims/${ed.edition}`), api(`/api/mains/${ed.edition}`), ...ed.articles.map((a) => api(`/api/articles/${a.slug}`))]);
      notify(`Saved ${ed.articles.length} reports for offline reading.`);
    } catch { notify('Could not save for offline reading. Check the connection and try again.'); }
  };
  return (
    <header className="topbar">
      <button className="tool menu-btn" onClick={onMenu} aria-label="Open sections"><Icon name="lines" /></button>
      <form className="searchbox" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}>
        <Icon name="search" /><input id="global-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reports, schemes, judgments…" aria-label="Search" /><kbd>/</kbd>
      </form>
      <div className="top-tools">
        {summary.streak > 0 && <span className="tool streak" title="Days in a row with reading or practice"><Icon name="bolt" />{summary.streak}-day streak</span>}
        <button className="tool" onClick={() => dateRef.current?.showPicker?.() || dateRef.current?.click()} title="Open another day’s edition"><Icon name="cal" /><span className="lbl">Another day</span>
          <input ref={dateRef} type="date" className="sr" max={istToday()} onChange={(e) => e.target.value && nav(`/e/${e.target.value}`)} tabIndex={-1} />
        </button>
        <button className="tool" onClick={saveOffline} title="Save today’s edition to read offline"><Icon name="download" /><span className="lbl">Offline</span></button>
        <button className={`tool ${prefs.focus ? 'on' : ''}`} onClick={() => setPrefs({ focus: !prefs.focus })} title="Focus: hide everything but the report"><Icon name="focus" /></button>
        <button className="tool" onClick={() => setPrefs({ theme: themes[(themes.indexOf(prefs.theme) + 1) % 3] })} title={`Theme: ${prefs.theme}`}><Icon name={prefs.theme === 'dark' ? 'moon' : 'sun'} /><span className="lbl">{prefs.theme[0].toUpperCase() + prefs.theme.slice(1)}</span></button>
        <button className="tool" onClick={() => setKeysOpen(true)} title="Keyboard shortcuts"><Icon name="help" /></button>
        {user && !user.isGuest
          ? <Link to="/account" className="tool" title={user.email}><span className="avatar">{(user.name || 'U')[0].toUpperCase()}</span></Link>
          : <Link to="/account" className="btn btn-primary sm">Sign in</Link>}
      </div>
    </header>
  );
}

export default function Shell() {
  const { prefs, toast, keysOpen, setKeysOpen } = useApp();
  const loc = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const home = loc.pathname === '/' || loc.pathname.startsWith('/news/') || loc.pathname.startsWith('/e/');
  useEffect(() => setNavOpen(false), [loc.pathname]);
  useEffect(() => {
    const h = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
      if (e.key === '?') setKeysOpen(true);
      if (e.key === '/') { e.preventDefault(); document.getElementById('global-search')?.focus(); }
      if (e.key === 'Escape') { setKeysOpen(false); setNavOpen(false); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [setKeysOpen]);
  return (
    <div className={`app ${prefs.focus ? 'focus' : ''} ${navOpen ? 'nav-open' : ''}`}>
      <Sidebar onNavigate={() => setNavOpen(false)} />
      <div className="col">
        <TopBar onMenu={() => setNavOpen(!navOpen)} />
        <main className={`main ${home ? 'main-home' : ''}`}>
          <Outlet />
          {!home && <footer className="footer">Reports come from The Hindu, the Indian Express and PIB, and from papers you upload. Each links to its source. Summaries, marks and practice questions are Patrika’s.<span className="credit-line">Made by <b>Anurag Verma</b>, BPSC 70th (LEO)</span></footer>}
        </main>
      </div>
      {keysOpen && <KeysDialog onClose={() => setKeysOpen(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
