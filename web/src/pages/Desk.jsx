// The desk: start the news run, check the log, clear the sample reports. Admin accounts only.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { useApi, Loading, istToday, fmtLong } from '../lib/util.jsx';

const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '–');
const STEP = { pending: 'waiting', working: 'being read', ready: 'read, not yet placed', saved: 'added', dropped: 'left out (edition full)', skipped: 'skipped', error: 'failed' };

export default function Desk() {
  const { user, notify } = useApp();
  const s = useApi(user?.isAdmin ? '/api/admin/status' : null, [user?.isAdmin]);
  const [edition, setEdition] = useState(istToday());
  const [busy, setBusy] = useState('');
  const running = (s.data?.queue || []).some((r) => ['pending', 'working'].includes(r.status)) || (s.data?.log?.[0] && !s.data.log[0].finished_at);
  useEffect(() => { if (!running && !busy) return; const t = setInterval(s.reload, 4000); return () => clearInterval(t); }, [running, busy, s.reload]);

  if (!user) return <Loading />;
  if (!user.isAdmin) return (
    <div className="page narrow"><h1 className="page-title">The desk</h1>
      <p>This page is for the people who run the site. Sign in with an admin account (the first account made on the site, or one listed in <code>ADMIN_EMAILS</code>).</p></div>
  );
  const go = async (what, path, body) => {
    setBusy(what);
    try { await api.post(path, body); notify(what === 'clear' ? 'Sample reports removed.' : 'Started. The log below fills in as it runs.'); s.reload(); }
    catch (e) { notify(e.message); }
    setBusy('');
  };
  const c = s.data?.counts || {};
  const byEdition = {};
  for (const r of s.data?.queue || []) (byEdition[r.edition] ||= []).push(r);
  return (
    <div className="page wide">
      <h1 className="page-title">The desk</h1>
      <p className="lead">The news run reads The Hindu, Indian Express and PIB at 05:45 and 09:45 IST on its own. Start it here when you want it now.</p>
      <div className="desk-grid">
        <div className="card">
          <b>News run</b>
          <p className="muted small">{s.data?.ai ? 'AI marking is on.' : 'AI marking is off (no LLM_API_KEY), so reports are marked by rules. Add a key for better key points and questions.'}</p>
          <label className="small">Edition <input type="date" value={edition} max={istToday()} onChange={(e) => setEdition(e.target.value)} /></label>
          <div className="row gap wrap" style={{ marginTop: 10 }}>
            <button className="btn btn-yellow" disabled={!!busy || running} onClick={() => go('ingest', '/api/admin/ingest', { edition })}>{running ? 'Running…' : 'Run the news now'}</button>
            <button className="btn" disabled={!!busy} onClick={() => go('tg', '/api/admin/telegram')}>Check all Telegram channels</button>
          </div>
        </div>
        <div className="card">
          <b>On the site</b>
          <ul className="desk-counts">
            <li><span>Reports for everyone</span><b>{c.public_reports ?? '–'}</b></li>
            <li><span>Latest edition</span><b>{c.latest ? fmtLong(c.latest) : '–'}</b></li>
            <li><span>Accounts (and guests)</span><b>{c.accounts ?? '–'} ({c.visitors ?? '–'})</b></li>
            <li><span>Telegram channels on</span><b>{c.channels ?? '–'}</b></li>
            <li><span>Sample reports</span><b>{c.samples ?? '–'}</b></li>
          </ul>
          {c.samples > 0 && <button className="btn sm ghost" disabled={!!busy} onClick={() => confirm('Remove the sample reports that came with the site? Real reports stay.') && go('clear', '/api/admin/clear-samples')}>Remove the sample reports</button>}
        </div>
      </div>
      <h3>Queue</h3>
      {!Object.keys(byEdition).length && <p className="muted small">Empty. It fills when a run starts.</p>}
      {Object.entries(byEdition).map(([ed, rows]) => (
        <p key={ed} className="small"><b>{fmtLong(ed)}:</b> {rows.map((r) => `${r.n} ${STEP[r.status] || r.status}`).join(', ')}</p>
      ))}
      <h3>Runs</h3>
      {!s.data ? <Loading /> : (
        <table className="tbl">
          <thead><tr><th>Started</th><th>Edition</th><th>New in feeds</th><th>Added</th><th>Problems</th></tr></thead>
          <tbody>{(s.data?.log || []).map((r) => (
            <tr key={r.id}><td>{when(r.started_at)}{!r.finished_at && <span className="muted"> (running)</span>}</td><td><Link className="ul" to={`/e/${r.edition}`}>{r.edition}</Link></td><td>{r.fetched}</td><td>{r.kept}</td>
              <td className="small">{(r.errors || []).length ? <details><summary>{r.errors.length}</summary>{r.errors.slice(0, 10).map((e, i) => <div key={i} className="muted">{e}</div>)}</details> : '–'}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
