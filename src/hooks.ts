import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { store, type User } from './data/store';

export const UserContext = createContext<{ user: User | null; ready: boolean }>({ user: null, ready: false });
export const useUser = () => useContext(UserContext);
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Beklenmeyen bir hata oluştu.');

/** Loads data and refreshes it when the database changes or the user returns to the tab. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState('');
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try { const d = await load(); if (mine === turn.current) { setData(d); setError(''); } }
    catch (e) { if (mine === turn.current) setError(message(e)); }
  }, deps); // eslint-disable-line
  useEffect(() => {
    let timer = 0;
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => void reload(), 200); };
    setData(undefined); void reload();
    const stop = store.subscribe(soon);
    const visible = () => { if (!document.hidden) soon(); };
    document.addEventListener('visibilitychange', visible); window.addEventListener('online', soon);
    return () => { turn.current++; clearTimeout(timer); stop(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', soon); };
  }, [reload]);
  return { data, error, reload };
}

/** For save buttons: prevents double clicks and keeps the error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return false;
    setBusy(true); setError('');
    try { await f(); return true; } catch (e) { setError(message(e)); return false; } finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

/** True on phone-sized screens. */
export function useNarrow() {
  const query = '(max-width: 719px)';
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query), f = () => setNarrow(m.matches);
    m.addEventListener('change', f); f();
    return () => m.removeEventListener('change', f);
  }, []);
  return narrow;
}
