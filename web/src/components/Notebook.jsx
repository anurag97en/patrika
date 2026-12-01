import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from './Icon.jsx';

const PURPOSES = ['Prelims', 'Mains', 'Example', 'Data', 'Essay'];

function Pencil({ value, onChange, tall }) {
  const ref = useRef(null);
  const [erase, setErase] = useState(false);
  const drawing = useRef(false);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    if (value) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0); img.src = value; }
  }, [value, tall]);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); const t = e.touches?.[0] || e; return [(t.clientX - r.left) * (ref.current.width / r.width), (t.clientY - r.top) * (ref.current.height / r.height)]; };
  const start = (e) => { drawing.current = true; const ctx = ref.current.getContext('2d'); ctx.beginPath(); ctx.moveTo(...pos(e)); };
  const move = (e) => {
    if (!drawing.current) return; e.preventDefault();
    const ctx = ref.current.getContext('2d');
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    ctx.lineWidth = erase ? 18 : 2.2; ctx.lineCap = 'round';
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink');
    ctx.lineTo(...pos(e)); ctx.stroke();
  };
  const end = () => { if (!drawing.current) return; drawing.current = false; onChange(ref.current.toDataURL('image/png')); };
  return (
    <div className="pencil">
      <div className="pencil-tools">
        <button className={`chip ${!erase ? 'on' : ''}`} onClick={() => setErase(false)}><Icon name="pen" /> Pencil</button>
        <button className={`chip ${erase ? 'on' : ''}`} onClick={() => setErase(true)}><Icon name="eraser" /> Eraser</button>
        <button className="chip" onClick={() => onChange(null)}><Icon name="trash" /> Clear</button>
      </div>
      <canvas ref={ref} width={640} height={tall ? 900 : 420} onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end} onTouchStart={start} onTouchMove={move} onTouchEnd={end} />
    </div>
  );
}

export default function Notebook({ report, onChange, focusSignal }) {
  const { notify } = useApp();
  const nb = report.mine.notes.find((n) => n.origin === 'notebook');
  const [text, setText] = useState(nb?.text || '');
  const [kind, setKind] = useState(nb?.kind || null);
  const [drawing, setDrawing] = useState(nb?.drawing || null);
  const [mode, setMode] = useState('type');
  const [tall, setTall] = useState(false);
  const [saved, setSaved] = useState(true);
  const ta = useRef(null);

  useEffect(() => { setText(nb?.text || ''); setKind(nb?.kind || null); setDrawing(nb?.drawing || null); setSaved(true); /* eslint-disable-next-line */ }, [report.slug]);
  useEffect(() => { if (focusSignal) { setMode('type'); setTimeout(() => ta.current?.focus(), 50); } }, [focusSignal]);

  // autosave, debounced
  useEffect(() => {
    if (saved) return;
    const t = setTimeout(async () => {
      try { await api.post(`/api/articles/${report.slug}/notes`, { origin: 'notebook', text, kind, drawing }); setSaved(true); onChange?.(); } catch (e) { notify(e.message); }
    }, 800);
    return () => clearTimeout(t);
  }, [text, kind, drawing, saved, report.slug, notify, onChange]);

  const edit = (fn) => (v) => { fn(v); setSaved(false); };
  const hls = report.mine.highlights;
  const updateHl = async (h, patch) => { await api.patch(`/api/highlights/${h.id}`, patch); onChange?.(); };
  const delHl = async (h) => { await api.del(`/api/highlights/${h.id}`); onChange?.(); };

  return (
    <div className="notebook">
      <div className="nb-head">
        <b>Your note</b>
        <span className="muted small">{saved ? 'Saved' : 'Saving…'}</span>
      </div>
      <div className="row gap">
        <span className="muted small">For</span>
        {['Prelims', 'Mains'].map((k) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => edit(setKind)(kind === k ? null : k)}>{k}</button>)}
        <span className="grow" />
        <button className={`chip ${mode === 'type' ? 'on' : ''}`} onClick={() => setMode('type')}><Icon name="type" /> Type</button>
        <button className={`chip ${mode === 'pencil' ? 'on' : ''}`} onClick={() => setMode('pencil')}><Icon name="pen" /> Pencil</button>
        <button className="chip" onClick={() => setTall(!tall)}>{tall ? 'Less space' : 'More space'}</button>
      </div>
      {mode === 'type'
        ? <textarea ref={ta} className="booklet" rows={tall ? 18 : 8} value={text} onChange={(e) => edit(setText)(e.target.value)} placeholder="Write it the way you would in the exam: the point, the figure, the argument…" />
        : <Pencil value={drawing} onChange={edit(setDrawing)} tall={tall} />}

      <div className="nb-head" style={{ marginTop: 22 }}><b>Your marks</b><span className="muted small">{hls.length} of 8</span></div>
      <p className="muted small">Up to eight per report, so the few that matter stand out when you revise.</p>
      {!hls.length && <p className="muted small">Turn on <b>Pen</b> above the report, then click a sentence or drag across words to mark it.</p>}
      <ul className="hl-list">
        {hls.map((h) => (
          <li key={h.id}>
            <blockquote>{h.text}</blockquote>
            <div className="row gap wrap">
              {PURPOSES.map((p) => <button key={p} className={`chip xs ${h.purpose === p ? 'on' : ''}`} onClick={() => updateHl(h, { purpose: p })}>{p}</button>)}
              <span className="grow" />
              <button className="icon-btn" title="Remove" onClick={() => delHl(h)}><Icon name="trash" /></button>
            </div>
            <input className="hl-note" defaultValue={h.note || ''} placeholder="Add a note beside this mark" onBlur={(e) => e.target.value !== (h.note || '') && updateHl(h, { note: e.target.value })} />
          </li>
        ))}
      </ul>
    </div>
  );
}
