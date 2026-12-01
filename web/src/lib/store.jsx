import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setToken } from './api.js';

const Ctx = createContext(null);
const PREFS_KEY = 'pt-prefs';
const defaultPrefs = { theme: 'system', fontScale: 100, focus: false, railCollapsed: false, listCollapsed: false };

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [summary, setSummary] = useState({ streak: 0, readToday: 0, readSlugs: [], bookmarks: [] });
  const [prefs, setPrefsState] = useState(() => ({ ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }));
  const [toast, setToast] = useState(null);
  const [keysOpen, setKeysOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const me = await api('/api/auth/me');
      setUser(me.user);
      setSummary(await api('/api/me/summary'));
    } catch { /* offline */ }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const setPrefs = (patch) => setPrefsState((p) => {
    const n = { ...p, ...patch };
    localStorage.setItem(PREFS_KEY, JSON.stringify(n));
    return n;
  });

  useEffect(() => {
    const apply = () => {
      const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [prefs.theme]);

  const notify = useCallback((msg) => { setToast(msg); clearTimeout(window.__pt_t); window.__pt_t = setTimeout(() => setToast(null), 2600); }, []);

  const auth = {
    async login(email, password) { const r = await api.post('/api/auth/login', { email, password }); setToken(r.token); await refresh(); return r; },
    async register(email, password, name) { const r = await api.post('/api/auth/register', { email, password, name }); setToken(r.token); await refresh(); return r; },
    async logout() { setToken(null); setUser(null); await refresh(); },
  };

  const markRead = (slug) => setSummary((s) => (s.readSlugs.includes(slug) ? s : { ...s, readSlugs: [...s.readSlugs, slug], readToday: s.readToday + 1 }));
  const setBookmarked = (slug, on) => setSummary((s) => ({ ...s, bookmarks: on ? [...new Set([...s.bookmarks, slug])] : s.bookmarks.filter((b) => b !== slug) }));

  return <Ctx.Provider value={{ user, summary, refresh, prefs, setPrefs, toast, notify, keysOpen, setKeysOpen, auth, markRead, setBookmarked }}>{children}</Ctx.Provider>;
}
export const useApp = () => useContext(Ctx);
