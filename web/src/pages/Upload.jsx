import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { useApi, istToday, fmtLong, useConfig } from '../lib/util.jsx';
import { Icon } from '../components/Icon.jsx';
import { SourceTabs } from './Telegram.jsx';

const PAPERS = ['The Hindu', 'Indian Express', 'PIB', 'The Times of India', 'Hindustan Times', 'The Tribune', 'Deccan Herald', 'The Statesman', 'Business Standard', 'Mint', 'The Economic Times', 'Financial Express', 'The Telegraph', 'Down To Earth', 'Yojana', 'Kurukshetra'];
const STATUS = { uploading: 'Sending', queued: 'Waiting', parsing: 'Reading', 'needs-ocr': 'Read here', review: 'Check and add', publishing: 'Marking', done: 'Added', error: 'Failed' };
const BUSY = ['uploading', 'queued', 'parsing', 'publishing'];
const readerLib = () => import('../lib/reader.js');
const METHOD = { 'pdf-text': 'PDF text layer', 'ai-vision': 'AI reading', ai: 'AI reading', ocr: 'OCR', text: 'Text file', html: 'Web page', browser: 'Your browser' };
const methodName = (m) => String(m || '').split('+').map((x) => METHOD[x] || x).join(' and ').toLowerCase();

function UploadForm({ onCreated }) {
  const { user, notify } = useApp();
  const [files, setFiles] = useState([]);
  const [paper, setPaper] = useState('');
  const [edition, setEdition] = useState(istToday());
  const [method, setMethod] = useState('auto');
  const [visibility, setVisibility] = useState('private');
  const [addNow, setAddNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef(null);
  const add = (list) => {
    const picked = [...list].filter((x) => /\.(pdf|png|jpe?g|webp|gif|txt|md|html?)$/i.test(x.name)); // copy now: the FileList empties when the input resets
    setFiles((f) => [...f, ...picked]);
  };
  const [step, setStep] = useState('');
  const config = useConfig();
  const submit = async (e) => {
    e.preventDefault();
    if (!files.length) return notify('Choose a file first.');
    if (!paper.trim()) return notify('Say which paper this is.');
    setBusy(true);
    try {
      const { readInBrowser, toBase64 } = await readerLib();
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const r = await readInBrowser(sorted, { method, aiVision: !!config?.aiVision, progress: setStep });
      const base = { paperName: paper.trim(), edition, visibility, filename: files.map((f) => f.name).join(', '), pages: r.pages, autoPublish: addNow };
      if (r.send.length && r.articles.length) notify('Some pages were read here and the rest go to the AI reader. They are kept as two uploads.');
      let first = null;
      if (r.articles.length || !r.send.length) {
        const u = await api.post('/api/uploads', { ...base, method: r.method, candidates: r.articles });
        first = u.id;
      }
      if (r.send.length) {
        const u = await api.post('/api/uploads', { ...base, method: 'ai-vision', files: r.send.length });
        for (const [k, f] of r.send.entries()) {
          setStep(`Sending page ${k + 1} of ${r.send.length}`);
          await api.post(`/api/uploads/${u.id}/files`, { n: k + 1, name: f.name, mime: f.mime, b64: await toBase64(f.blob) });
        }
        await api.post(`/api/uploads/${u.id}/read`, { method: method === 'ai' ? 'ai' : 'auto' });
        first ||= u.id;
      }
      setFiles([]); onCreated(first);
    } catch (x) { notify(x.message); }
    finally { setBusy(false); setStep(''); }
  };
  const mb = (files.reduce((n, f) => n + f.size, 0) / 1048576).toFixed(1);
  return (
    <form className="card upload-form" onSubmit={submit}>
      <div className={`dropzone ${drag ? 'over' : ''}`} onClick={() => input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
        <Icon name="upload" size={26} />
        <b>Drop the paper here, or click to choose</b>
        <span className="muted small">E-paper PDF, photos of the pages (JPG, PNG), a .txt or a saved .html page</span>
        <input ref={input} type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.html,.htm" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f, i) => <li key={i}><Icon name="doc" /> {f.name} <span className="muted small">{(f.size / 1048576).toFixed(1)} MB</span><span className="grow" /><button type="button" className="icon-btn" onClick={() => setFiles(files.filter((_, k) => k !== i))}><Icon name="x" /></button></li>)}
          <li className="muted small">{files.length} file{files.length > 1 ? 's' : ''}, {mb} MB. Photos are read as pages in the order of their names.</li>
        </ul>
      )}
      <label>Which paper<input list="papers" value={paper} onChange={(e) => setPaper(e.target.value)} placeholder="e.g. The Tribune" /></label>
      <datalist id="papers">{PAPERS.map((p) => <option key={p} value={p} />)}</datalist>
      <label>Edition date<input type="date" value={edition} max={istToday()} onChange={(e) => setEdition(e.target.value)} /></label>
      <div className="field">
        <span>How to read it</span>
        <div className="seg">
          {[['auto', 'Automatic'], ['ai', 'AI reading'], ['text', 'Text only']].map(([k, l]) => <button type="button" key={k} className={method === k ? 'on' : ''} onClick={() => setMethod(k)}>{l}</button>)}
        </div>
        <span className="muted small">{{ auto: `Uses the PDF’s own text where it has one. Scans and photos are ${config?.aiVision ? 'read by the AI' : 'read with OCR in your browser'}.`, ai: config?.aiVision ? 'The AI reads each page like a person would. Best for crowded layouts and scans.' : 'AI reading is off on this site (no AI key is set), so scans are read with OCR instead.', text: 'Only the text already in the file. Fastest; no AI and no OCR.' }[method]}</span>
        <span className="muted small">The file is read in your browser first, so even a large e-paper PDF works.</span>
      </div>
      <div className="field">
        <span>Who sees the reports</span>
        <div className="seg">
          <button type="button" className={visibility === 'private' ? 'on' : ''} onClick={() => setVisibility('private')}>Only me</button>
          <button type="button" className={visibility === 'public' ? 'on' : ''} disabled={!user?.isAdmin} onClick={() => setVisibility('public')}>Everyone</button>
        </div>
        {!user?.isAdmin && <span className="muted small">Adding to everyone’s edition is for the desk (admins).</span>}
      </div>
      <div className="field">
        <span>After reading</span>
        <div className="seg">
          <button type="button" className={addNow ? 'on' : ''} onClick={() => setAddNow(true)}>Add to the edition</button>
          <button type="button" className={!addNow ? 'on' : ''} onClick={() => setAddNow(false)}>Let me check first</button>
        </div>
        <span className="muted small">{addNow
          ? 'The reports go straight onto the home page, one by one as they are marked. Mastheads, adverts and very short pieces are left out.'
          : 'You see every piece found and choose which to add. Nothing reaches the home page until you press Add.'}</span>
      </div>
      {busy && step && <div className="progress-line"><span className="spinner" />{step}</div>}
      <button className="btn btn-yellow" disabled={busy}>{busy ? 'Reading…' : addNow ? 'Read and add the paper' : 'Read the paper'}</button>
    </form>
  );
}

function Candidate({ c, i, update, mergeUp, remove, first }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`cand ${c.keep ? 'kept' : ''}`}>
      <div className="cand-head">
        <input type="checkbox" checked={c.keep} onChange={(e) => update({ keep: e.target.checked })} title="Add this one" />
        {c.page && <span className="chip xs">p. {c.page}</span>}
        <input className="cand-title" value={c.title} onChange={(e) => update({ title: e.target.value })} />
        <select value={c.type || ''} onChange={(e) => update({ type: e.target.value || undefined })} title="Kind of report">
          <option value="">Kind: auto</option><option value="news">News</option><option value="explained">Explained</option><option value="editorial">Editorial</option><option value="feature">Feature</option>
        </select>
      </div>
      <div className="cand-meta muted small">
        <span>{c.words} words, {c.paragraphs.length} paragraphs</span>
        {c.author && <span>by {c.author}{c.dateline ? `, ${c.dateline}` : ''}</span>}
        <span className="grow" />
        <button className="ul" onClick={() => setOpen(!open)}>{open ? 'Hide text' : 'Show text'}</button>
        {!first && <button className="ul" onClick={mergeUp} title="Use when one report was split in two, e.g. continued on another page">Join to the one above</button>}
        <button className="ul" onClick={remove}>Remove</button>
      </div>
      {!open && <p className="cand-preview">{c.paragraphs[0]?.slice(0, 220)}{c.paragraphs[0]?.length > 220 ? '…' : ''}</p>}
      {open && (
        <>
          <div className="row gap small">
            <input placeholder="Author" value={c.author || ''} onChange={(e) => update({ author: e.target.value || null })} />
            <input placeholder="Dateline" value={c.dateline || ''} onChange={(e) => update({ dateline: e.target.value || null })} />
          </div>
          <textarea className="cand-text" rows={Math.min(18, 4 + c.paragraphs.length * 2)} value={c.paragraphs.join('\n\n')}
            onChange={(e) => update({ paragraphs: e.target.value.split(/\n\s*\n/) })} />
          <span className="muted small">A blank line starts a new paragraph.</span>
        </>
      )}
      <span className="cand-n">{i + 1}</span>
    </li>
  );
}

function Review({ id, onChanged }) {
  const { notify } = useApp();
  const nav = useNavigate();
  const [u, setU] = useState(null);
  const [cands, setCands] = useState(null);
  const [ocr, setOcr] = useState('');
  const dirty = useRef(false);
  const load = useCallback(async () => {
    const x = await api(`/api/uploads/${id}`);
    setU(x);
    if (!dirty.current) setCands(x.candidates);
    return x;
  }, [id]);
  useEffect(() => { dirty.current = false; setCands(null); load(); }, [id, load]);
  useEffect(() => {
    if (!u || !BUSY.includes(u.status)) return;
    const t = setInterval(async () => { const x = await load(); if (!BUSY.includes(x.status)) onChanged(); }, 2000);
    return () => clearInterval(t);
  }, [u, load, onChanged]);
  // autosave the reviewed list
  useEffect(() => {
    if (!dirty.current || !cands || u?.status !== 'review') return;
    const t = setTimeout(async () => { try { await api.put(`/api/uploads/${id}/candidates`, { candidates: cands }); dirty.current = false; } catch (e) { notify(e.message); } }, 700);
    return () => clearTimeout(t);
  }, [cands, id, u, notify]);

  if (!u) return <div className="card muted">Loading…</div>;
  const edit = (fn) => { dirty.current = true; setCands(fn); };
  const update = (i) => (patch) => edit((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch, words: (patch.paragraphs || c.paragraphs).join(' ').split(/\s+/).length } : c)));
  const mergeUp = (i) => () => edit((cs) => {
    const a = cs[i - 1], b = cs[i];
    const merged = { ...a, paragraphs: [...a.paragraphs, ...b.paragraphs], keep: a.keep || b.keep };
    merged.words = merged.paragraphs.join(' ').split(/\s+/).length;
    return [...cs.slice(0, i - 1), merged, ...cs.slice(i + 1)];
  });
  const remove = (i) => () => edit((cs) => cs.filter((_, k) => k !== i));
  const setAll = (keep) => edit((cs) => cs.map((c) => ({ ...c, keep })));
  const kept = (cands || []).filter((c) => c.keep).length;
  const publish = async () => {
    try {
      await api.put(`/api/uploads/${id}/candidates`, { candidates: cands, edition: u.edition }); dirty.current = false;
      setU(await api.post(`/api/uploads/${id}/publish`)); onChanged();
    } catch (e) { notify(e.message); }
  };
  const del = async (withReports) => {
    if (!confirm(withReports ? 'Delete this upload and the reports made from it? This cannot be undone.' : 'Delete this upload? Reports already added stay.')) return;
    await api.del(`/api/uploads/${id}${withReports ? '?reports=1' : ''}`); onChanged(); nav('/upload');
  };
  const busy = BUSY.includes(u.status);
  const readHere = async () => {
    setOcr('Getting the pages');
    try {
      const list = await api(`/api/uploads/${id}/files`);
      const blobs = [];
      for (const f of list) {
        const x = await api(`/api/uploads/${id}/files/${f.n}`);
        blobs.push({ name: x.name, blob: await (await fetch(`data:${x.mime};base64,${x.b64}`)).blob() });
      }
      const { ocrBlobs } = await readerLib();
      const arts = await ocrBlobs(blobs, setOcr);
      await api.put(`/api/uploads/${id}/candidates`, { candidates: arts });
      dirty.current = false; await load(); onChanged();
    } catch (e) { notify(e.message); }
    finally { setOcr(''); }
  };

  return (
    <div className="review-panel">
      <div className="row gap wrap">
        <div>
          <div className="eyebrow">{STATUS[u.status]}</div>
          <h2 className="serif" style={{ margin: 0 }}>{u.paperName}, <span className="muted">{fmtLong(u.edition)}</span></h2>
          <div className="muted small">{u.filename}{u.pages ? `, ${u.pages} page${u.pages > 1 ? 's' : ''}` : ''}{u.method ? `, read by ${methodName(u.method)}` : ''}, {u.visibility === 'public' ? 'for everyone' : 'only for you'}</div>
        </div>
        <span className="grow" />
        <button className="btn ghost sm" onClick={() => del(false)}><Icon name="trash" /> Delete upload</button>
        {u.published > 0 && <button className="btn ghost sm" onClick={() => del(true)}>Delete with its reports</button>}
      </div>
      {busy && <div className="progress-line"><span className="spinner" />{u.progress || 'Working…'}</div>}
      {u.status === 'publishing' && <p className="muted">Reports appear on the home page as each one is marked. <Link className="ul" to={u.edition === istToday() ? '/' : `/e/${u.edition}`}>Open the edition of {fmtLong(u.edition)}</Link></p>}
      {u.status === 'error' && <div className="err card">{u.error}</div>}
      {u.status === 'needs-ocr' && (
        <div className="card">
          <p>These photos need reading. This site has no AI key, so they are read here, in your browser, with OCR. It takes about half a minute a page.</p>
          {ocr ? <div className="progress-line"><span className="spinner" />{ocr}</div> : <button className="btn btn-yellow" onClick={readHere}>Read the photos here</button>}
        </div>
      )}
      {u.status === 'done' && (
        <div className="card">
          <b>{u.progress}</b>
          <ul className="done-list">{(u.reports || []).map((r) => <li key={r.slug}><Link className="ul" to={`/news/${r.edition}/${r.slug}`}>{r.title}</Link></li>)}</ul>
          <Link className="btn btn-yellow" to={u.edition === istToday() ? '/' : `/e/${u.edition}`}>Open the edition of {fmtLong(u.edition)}</Link>
        </div>
      )}
      {u.status === 'review' && cands && (
        <>
          <p className="muted">{u.progress} Untick anything that is not a report (mastheads, adverts, captions). If one report came out in two pieces, join it to the one above.</p>
          <div className="review-bar">
            <button className="chip" onClick={() => setAll(true)}>Keep all</button>
            <button className="chip" onClick={() => setAll(false)}>Keep none</button>
            <span className="muted small">{kept} of {cands.length} ticked</span>
            <span className="grow" />
            <label className="small row gap">Edition <input type="date" value={u.edition} max={istToday()} onChange={(e) => { dirty.current = true; setU({ ...u, edition: e.target.value }); }} /></label>
            <button className="btn btn-yellow" disabled={!kept} onClick={publish}>Add {kept} report{kept === 1 ? '' : 's'} to the edition</button>
          </div>
          <ol className="cands">{cands.map((c, i) => <Candidate key={`${c.id}-${i}`} c={c} i={i} first={i === 0} update={update(i)} mergeUp={mergeUp(i)} remove={remove(i)} />)}</ol>
          {!cands.length && <p className="muted">Nothing was found in this file. Try “AI reading”, or a clearer scan.</p>}
        </>
      )}
    </div>
  );
}

export default function Upload() {
  const { id } = useParams();
  const nav = useNavigate();
  const list = useApi('/api/uploads');
  const onCreated = (newId) => { list.reload(); nav(`/upload/${newId}`); };
  return (
    <div className="page wide">
      <h1 className="page-title">Upload a paper</h1>
      <p className="lead">Have a paper the morning feeds do not cover, or an e-paper you subscribe to? Upload it. Each page is split into reports, you check the split, and the reports join the edition with the same treatment as the morning papers: key points, Prelims and Mains angles, GS paper and quiz questions.</p>
      <SourceTabs on="upload" />
      <div className="upload-grid">
        <div>
          <UploadForm onCreated={onCreated} />
          <h3>Your uploads</h3>
          {(list.data || []).length === 0 && <p className="muted small">Nothing uploaded yet.</p>}
          <ul className="upload-list">
            {(list.data || []).map((u) => (
              <li key={u.id}>
                <Link to={`/upload/${u.id}`} className={String(u.id) === id ? 'on' : ''}>
                  <b>{u.paperName}</b><span className="muted small">{fmtLong(u.edition)}, {u.filename}</span>
                  <span className={`status st-${u.status}`}>{STATUS[u.status]}{u.status === 'done' ? `: ${u.published}` : u.status === 'review' ? `: ${u.count} found` : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>{id ? <Review id={id} onChanged={list.reload} /> : (
          <div className="card how">
            <h3>How it works</h3>
            <ol className="steps">
              <li><b>Upload</b> the PDF, photos of the pages, or a text file, and say which paper and which day.</li>
              <li><b>Check the split.</b> Untick mastheads and adverts, fix a title, join a report that ran on to another page.</li>
              <li><b>Add to the edition.</b> Each report gets key points, Prelims and Mains angles, desk marks, its GS paper and syllabus tags, and quiz questions.</li>
            </ol>
            <p className="muted small">Uploads you make are visible only to you unless you are on the desk. Only upload papers you have the right to use.</p>
          </div>
        )}</div>
      </div>
    </div>
  );
}
