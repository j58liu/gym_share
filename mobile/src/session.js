import { fetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

const Session = createContext(null);
export const useSession = () => use(Session);

async function call({ server, token }, path, options = {}) {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), 30000);
  let res, data;
  try {
    res = await fetch(`${server}/api/${path}`, {
      ...options,
      signal: giveUp.signal,
      headers: { 'X-Client': 'app', ...(token && { Authorization: `Bearer ${token}` }) },
    });
    data = await res.json().catch(() => ({}));
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something broke. Try again.'), { status: res.status });
  return data;
}

export function SessionProvider({ children }) {
  const [login, setLogin] = useState(undefined); // undefined while loading, null when logged out
  const [server, setServer] = useState('');      // remembered after logging out
  const [s, setS] = useState(null);              // latest state from the server
  const [error, setError] = useState('');
  const [shown, setShown] = useState(0);         // the group on the You tab

  useEffect(() => {
    (async () => {
      try {
        setServer((await SecureStore.getItemAsync('server')) || '');
        setShown(Number(await SecureStore.getItemAsync('group')));
        setLogin(JSON.parse((await SecureStore.getItemAsync('login')) || 'null'));
      } catch { setLogin(null); }
    })();
  }, []);

  const forget = useCallback(async () => {
    setLogin(null);
    setS(null);
    setError('');
    await SecureStore.deleteItemAsync('login');
  }, []);

  // Calls the server as the logged-in member. Every answer except logout is a fresh state.
  const send = useCallback(async (path, options) => {
    try { const next = await call(login, path, options); setS(next); setError(''); return next; }
    catch (e) { if (e.status === 401) await forget(); throw e; }
  }, [login, forget]);

  const refresh = useCallback(() => send('home').catch(e => setError(e.message)), [send]);

  useEffect(() => {
    if (!login) return;
    refresh();
    const sub = AppState.addEventListener('change', now => { if (now === 'active') refresh(); });
    return () => sub.remove();
  }, [login, refresh]);

  const value = useMemo(() => ({
    login, server, s, error, send, refresh, shown,
    post: (path, data) => send(path, { method: 'POST', body: JSON.stringify(data) }),
    show: id => { setShown(id); SecureStore.setItemAsync('group', String(id)).catch(() => {}); },
    // What an invite code leads to, before joining it.
    lookUp: code => call(login, 'invite', { method: 'POST', body: JSON.stringify({ code }) }),
    // path is 'join' or 'login'
    enter: async (to, path, fields) => {
      const { token, ...state } = await call({ server: to }, path, { method: 'POST', body: JSON.stringify(fields) });
      const next = { server: to, token };
      await SecureStore.setItemAsync('server', to);
      await SecureStore.setItemAsync('login', JSON.stringify(next));
      setServer(to);
      setS(state);
      setLogin(next);
    },
    leave: async () => {
      await call(login, 'logout', { method: 'POST' }).catch(() => {}); // still log out here when offline
      await forget();
    },
  }), [login, server, s, error, shown, send, refresh, forget]);
  return <Session value={value}>{children}</Session>;
}
