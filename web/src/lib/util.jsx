import { useEffect, useState, useCallback, useRef } from 'react';
import { api } from './api.js';

export const SRC = { TH: 'The Hindu', IE: 'Indian Express', PIB: 'PIB' };
export const SRC_SHORT = { TH: 'TH', IE: 'IE', PIB: 'PIB' };
/** Display name of a report's paper: the three ingested papers, or the name given at upload. */
export const srcName = (o) => (o && (o.sourceName || o.source_name || SRC[o.source] || o.source)) || '';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const d = (iso) => new Date(iso + 'T00:00:00');
export const fmtLong = (iso) => iso && `${d(iso).getDate()} ${MONTHS[d(iso).getMonth()]} ${d(iso).getFullYear()}`;
export const fmtShort = (iso) => iso && `${d(iso).getDate()} ${MONTHS[d(iso).getMonth()].slice(0, 3)}`;
export const fmtDay = (iso) => iso && `${DAYS[d(iso).getDay()]}, ${fmtLong(iso)}`;
export const dow = (iso) => DAYS[d(iso).getDay()].slice(0, 3).toUpperCase();
export const mon = (iso) => MONTHS[d(iso).getMonth()].slice(0, 3).toUpperCase();
export const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const addDays = (iso, n) => new Date(d(iso).getTime() + n * 864e5 + 12 * 36e5).toISOString().slice(0, 10);

/** Render **bold** and [[link]] markup from In short lines. */
export function Rich({ text }) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/g);
  return parts.map((p, i) => {
    if (p.startsWith('**')) return <b key={i}>{p.slice(2, -2)}</b>;
    if (p.startsWith('[[')) return <a key={i} className="ul" href={`/search?q=${encodeURIComponent(p.slice(2, -2))}`}>{p.slice(2, -2)}</a>;
    return p;
  });
}
export const plain = (t) => String(t || '').replace(/\*\*|\[\[|\]\]/g, '');

export function useApi(path, deps = []) {
  const [state, set] = useState({ data: null, error: null, loading: true, path: null });
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const mine = ++seq.current; // only the latest request may set the state (a slow earlier one is dropped)
    set((s) => ({ ...s, loading: true }));
    api(path)
      .then((data) => { if (mine === seq.current) set({ data, error: null, loading: false, path }); })
      // a failed refresh of the same page keeps what is on screen; a failed first load shows the error
      .catch((error) => { if (mine === seq.current) set((s) => (s.path === path && s.data ? { ...s, loading: false } : { data: null, error, loading: false, path })); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(load, [load]);
  return { ...state, reload: load, setData: (fn) => set((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })) };
}

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const Loading = () => <div className="muted pad">Loading…</div>;
export const ErrorBox = ({ error }) => <div className="pad err">{error?.message || 'Something went wrong.'}</div>;

export function GsBadge({ gs }) { return gs ? <span className={`gs gs-${gs}`}>{gs}</span> : null; }
export function SourceMark({ source, short }) {
  return <span className={`src src-${source}`}><i className="src-dot" />{short ? SRC_SHORT[source] || source : SRC[source] || source}</span>;
}

// What this deployment can do (AI on or off, handwriting, Telegram account mode). Fetched once.
let configP = null;
export const getConfig = () => (configP ||= fetch('/api/config').then((r) => r.json()).catch(() => ({ ai: false, aiVision: false, handwriting: false })));
export function useConfig() {
  const [c, setC] = useState(null);
  useEffect(() => { getConfig().then(setC); }, []);
  return c;
}
