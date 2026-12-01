import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { useApi } from '../lib/util.jsx';
import { Icon } from '../components/Icon.jsx';

export const SourceTabs = ({ on }) => (
  <div className="tabs">
    <Link className={`tab ${on === 'upload' ? 'on' : ''}`} to="/upload"><Icon name="upload" /> Upload a file</Link>
    <Link className={`tab ${on === 'telegram' ? 'on' : ''}`} to="/telegram"><Icon name="telegram" /> Telegram channels</Link>
  </div>
);

const TAKE = [['text', 'Text posts'], ['links', 'Links to articles'], ['pdfs', 'PDFs'], ['photos', 'Photos of pages']];
const ST = { added: 'Added', review: 'Waiting for your check', skipped: 'Skipped', error: 'Failed' };
const ago = (iso) => { if (!iso) return 'never'; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

function ChannelForm({ status, onAdded }) {
  const { notify } = useApp();
  const [f, setF] = useState({ handle: '', mode: 'web', take: ['text', 'links', 'pdfs', 'photos'], paperName: '', autoPublish: false, visibility: 'private', minWords: 120 });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (t) => set('take')(f.take.includes(t) ? f.take.filter((x) => x !== t) : [...f.take, t]);
  const look = async () => {
    setBusy(true); setPreview(null);
    try { setPreview(await api.post('/api/telegram/preview', { handle: f.handle, mode: f.mode })); } catch (e) { setPreview({ error: e.message }); }
    setBusy(false);
  };
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/api/telegram/channels', { ...f, title: preview?.title }); notify('Channel added. It is checked every 30 minutes.'); setF({ ...f, handle: '' }); setPreview(null); onAdded(); }
    catch (x) { notify(x.message); }
  };
  const clientReady = status?.client.apiKeys && status?.client.session;
  return (
    <form className="card upload-form" onSubmit={add}>
      <label>Channel<input value={f.handle} onChange={(e) => set('handle')(e.target.value)} placeholder="@channelname or https://t.me/channelname" /></label>
      <div className="field">
        <span>Read it through</span>
        <div className="seg">
          <button type="button" className={f.mode === 'web' ? 'on' : ''} onClick={() => set('mode')('web')}>Public preview</button>
          <button type="button" className={f.mode === 'client' ? 'on' : ''} onClick={() => set('mode')('client')}>Telegram account</button>
        </div>
        <span className="muted small">{f.mode === 'web'
          ? 'No login. Public channels only. Gets text, links and photos; PDFs are only listed by name.'
          : clientReady ? 'Uses the Telegram account set up on the server. Reads channels it has joined, private ones too, and downloads PDFs.' : 'Not set up yet on the server: see the steps below.'}</span>
      </div>
      <div className="field">
        <span>What to take</span>
        <div className="row gap wrap">{TAKE.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={f.take.includes(k)} onChange={() => toggle(k)} /> {l}</label>)}</div>
      </div>
      <label>File PDFs and photos under<input list="papers-tg" value={f.paperName} onChange={(e) => set('paperName')(e.target.value)} placeholder="The paper they are, e.g. The Tribune (else the channel name)" /></label>
      <datalist id="papers-tg">{['The Hindu', 'Indian Express', 'PIB', 'The Times of India', 'Hindustan Times', 'The Tribune', 'Deccan Herald', 'Business Standard', 'Mint'].map((p) => <option key={p} value={p} />)}</datalist>
      <div className="field">
        <span>When a PDF or photos arrive</span>
        <div className="seg">
          <button type="button" className={!f.autoPublish ? 'on' : ''} onClick={() => set('autoPublish')(false)}>Hold for my check</button>
          <button type="button" className={f.autoPublish ? 'on' : ''} onClick={() => set('autoPublish')(true)}>Add straight away</button>
        </div>
      </div>
      <label>Skip text posts shorter than<span className="row gap"><input type="number" min={30} max={2000} value={f.minWords} onChange={(e) => set('minWords')(e.target.value)} style={{ width: 100 }} /> words</span></label>
      <div className="field">
        <span>Who sees the reports</span>
        <div className="seg">
          <button type="button" className={f.visibility === 'private' ? 'on' : ''} onClick={() => set('visibility')('private')}>Only me</button>
          <button type="button" className={f.visibility === 'public' ? 'on' : ''} disabled={!status?.isAdmin} onClick={() => set('visibility')('public')}>Everyone</button>
        </div>
      </div>
      <div className="row gap">
        <button type="button" className="btn" disabled={!f.handle || busy} onClick={look}>{busy ? 'Looking…' : 'Look at it first'}</button>
        <button className="btn btn-yellow" disabled={!f.handle}>Add the channel</button>
      </div>
      {preview?.error && <p className="err small">{preview.error}</p>}
      {preview?.posts && (
        <div className="tg-preview">
          <b>{preview.title || `@${preview.handle}`}</b> <span className="muted small">latest posts</span>
          <ul>{preview.posts.map((p) => <li key={p.id}><span className="muted small">#{p.id}{p.files.length ? `, ${p.files.join(', ')}` : ''}{p.links ? `, ${p.links} link${p.links > 1 ? 's' : ''}` : ''}</span><div>{p.text || <i className="muted">(no text)</i>}</div></li>)}</ul>
        </div>
      )}
    </form>
  );
}

function ChannelRow({ c, onChange }) {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const before = useRef(null);
  // a check runs in the background: refresh until the channel says it has finished
  useEffect(() => {
    if (!c.running && !busy) return;
    const t = setTimeout(onChange, 3000);
    if (busy && !c.running && before.current !== c.lastChecked) {
      setBusy(false);
      notify(c.lastError ? c.lastError : `Checked: ${c.added - (before.added ?? c.added)} new report(s) added`);
    }
    return () => clearTimeout(t);
  }, [c, busy, onChange, notify]);
  const run = async () => {
    before.current = c.lastChecked; before.added = c.added;
    setBusy(true);
    try { const r = await api.post(`/api/telegram/channels/${c.id}/run`); if (!r.started) notify('A check is already running.'); onChange(); }
    catch (e) { notify(e.message); setBusy(false); }
  };
  const patch = async (p) => { await api.patch(`/api/telegram/channels/${c.id}`, p); onChange(); };
  const del = async () => { if (confirm(`Stop reading @${c.handle}? Reports already added stay.`)) { await api.del(`/api/telegram/channels/${c.id}`); onChange(); } };
  return (
    <li className={`tg-row ${c.enabled ? '' : 'off'}`}>
      <div className="tg-main">
        <div className="row gap"><Icon name="telegram" size={18} /><b>{c.title || `@${c.handle}`}</b><a className="muted small" href={`https://t.me/${c.handle}`} target="_blank" rel="noreferrer">@{c.handle}</a></div>
        <div className="muted small">
          {c.mode === 'web' ? 'Public preview' : 'Telegram account'}; takes {c.take.map((t) => TAKE.find(([k]) => k === t)?.[1].toLowerCase()).join(', ')}
          {c.paperName ? `; files as ${c.paperName}` : ''}; {c.autoPublish ? 'adds files straight away' : 'holds files for a check'}; {c.visibility === 'public' ? 'for everyone' : 'only for you'}
        </div>
        <div className="small">Checked {ago(c.lastChecked)}, last post #{c.lastId || '–'}, <b>{c.added}</b> reports added{c.lastError && <span className="err"> · {c.lastError}</span>}</div>
      </div>
      <div className="row gap">
        <button className="btn sm" disabled={busy || c.running} onClick={run}>{busy || c.running ? 'Checking…' : 'Check now'}</button>
        <button className="btn sm ghost" onClick={() => patch({ enabled: !c.enabled })}>{c.enabled ? 'Pause' : 'Resume'}</button>
        <button className="icon-btn" onClick={del} title="Remove"><Icon name="trash" /></button>
      </div>
    </li>
  );
}

export default function Telegram() {
  const status = useApi('/api/telegram/status');
  const chans = useApi('/api/telegram/channels');
  const items = useApi('/api/telegram/items');
  const reload = () => { chans.reload(); items.reload(); };
  const cs = status.data?.client;
  return (
    <div className="page wide">
      <h1 className="page-title">Telegram channels</h1>
      <p className="lead">Add the channels that post the papers. New posts are read every 30 minutes: long text posts and linked articles become reports, and e-paper PDFs and page photos are split into reports like an upload.</p>
      <SourceTabs on="telegram" />
      <div className="upload-grid">
        <div>
          <ChannelForm status={status.data} onAdded={reload} />
          <div className="card small">
            <b>Telegram account mode</b>
            <ul className="setup">
              <li className={cs?.apiKeys ? 'ok' : ''}><Icon name={cs?.apiKeys ? 'check' : 'x'} size={14} /> API keys: get <code>api_id</code> and <code>api_hash</code> at my.telegram.org and add them as <code>TELEGRAM_API_ID</code> and <code>TELEGRAM_API_HASH</code> (on Netlify: Site configuration, Environment variables)</li>
              <li className={cs?.session ? 'ok' : ''}><Icon name={cs?.session ? 'check' : 'x'} size={14} /> Login: run <code>npm run telegram:login</code> once on your computer with the phone number of the account that has joined the channels, and save the session it prints as <code>TELEGRAM_SESSION</code></li>
            </ul>
            <p className="muted">Use a separate account for this. The saved session is a login to it.</p>
          </div>
        </div>
        <div>
          <h3 style={{ marginTop: 0 }}>Your channels</h3>
          {chans.data?.length === 0 && <p className="muted">No channel yet. Add one on the left.</p>}
          <ul className="tg-list">{(chans.data || []).map((c) => <ChannelRow key={c.id} c={c} onChange={reload} />)}</ul>
          <h3>What came in</h3>
          {items.data?.length === 0 && <p className="muted small">Nothing yet. Press Check now on a channel.</p>}
          <table className="tbl tg-items">
            <tbody>{(items.data || []).map((i) => (
              <tr key={i.id}>
                <td className="muted small">@{i.handle}<br /><a href={`https://t.me/${i.handle}/${i.msg_id}`} target="_blank" rel="noreferrer">#{i.msg_id}</a></td>
                <td><span className="chip xs">{i.kind}</span></td>
                <td>
                  {i.article_slug ? <Link className="ul" to={`/r/${i.article_slug}`}>{i.detail}</Link>
                    : i.upload_id ? <Link className="ul" to={`/upload/${i.upload_id}`}>{i.ref}</Link>
                      : <span>{i.kind === 'link' ? <a className="ul" href={i.ref} target="_blank" rel="noreferrer">{i.ref.slice(0, 70)}</a> : i.ref?.startsWith('https://t.me') ? '' : i.ref}</span>}
                  {!i.article_slug && i.detail && <div className="muted small">{i.detail}</div>}
                </td>
                <td><span className={`status st-${i.status === 'added' ? 'done' : i.status}`}>{ST[i.status]}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
