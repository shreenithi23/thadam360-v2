import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { connect, flush, request, type Session } from './api';
import { syncClock } from './format';

const vault = Platform.OS === 'web'
  ? { get: (k: string) => AsyncStorage.getItem(k), set: (k: string, v: string) => AsyncStorage.setItem(k, v), del: (k: string) => AsyncStorage.removeItem(k) }
  : { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, del: SecureStore.deleteItemAsync };

/** In development the API runs on the same computer as Metro, so guess that address. */
function guessBase() {
  // `npm start` in the top folder serves the app and the API from one address.
  if (process.env.EXPO_PUBLIC_API_URL === 'same-origin') return globalThis.location?.origin ?? '';
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Platform.OS === 'web' ? globalThis.location?.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:4000` : '';
}
export const homeFor = (s: Session | null) => (!s ? '/sign-in' : s.role === 'manager' ? '/overview' : '/kolam');
export const cleanUrl = (u: string) => { const t = u.trim().replace(/\/+$/, ''); return !t || /^https?:\/\//.test(t) ? t : `http://${t}`; };

type Value = {
  ready: boolean; session: Session | null; base: string; demo: boolean; shopGps: boolean; notice: string | null;
  setBase(u: string): Promise<void>; setShopGps(on: boolean): void; signIn(role: 'bdm' | 'manager', body: any): Promise<void>; signOut(): Promise<void>;
};
const Ctx = createContext<Value>(null as any);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [st, set] = useState({ ready: false, session: null as Session | null, base: '', demo: false, shopGps: false, notice: null as string | null });

  const ended = useCallback(() => {
    vault.del('session');
    set((x) => { connect(x.base, null, () => {}); return { ...x, session: null, notice: 'Your sign-in ended. Sign in again to carry on.' }; });
  }, []);
  const health = useCallback(async () => {
    try { const h = await request('GET', '/health'); syncClock(h.time); await AsyncStorage.setItem('health', JSON.stringify(h)); set((x) => ({ ...x, demo: h.demo })); } catch { /* Offline: keep what we know. */ }
  }, []);

  useEffect(() => {
    (async () => {
      const [saved, url, h, gps] = await Promise.all([vault.get('session'), AsyncStorage.getItem('base'), AsyncStorage.getItem('health'), AsyncStorage.getItem('shopGps')]);
      const session = saved ? JSON.parse(saved) : null, base = guessBase() || url || '', known = h ? JSON.parse(h) : null;
      if (known) syncClock(new Date(Date.now() + Math.round((Date.parse(known.time) - Date.now()) / 86_400_000) * 86_400_000).toISOString());
      connect(base, session, ended);
      if (session) await Promise.race([health(), new Promise((r) => setTimeout(r, 2500))]);
      set((x) => ({ ...x, ready: true, session, base, demo: x.demo || !!known?.demo, shopGps: gps === 'on' }));
      health();
    })();
  }, [ended, health]);

  // Try the outbox when the app comes back, and every 20 seconds while it is open.
  useEffect(() => {
    if (!st.session) return;
    flush();
    const t = setInterval(flush, 20_000), sub = AppState.addEventListener('change', (a) => { if (a === 'active') { flush(); health(); } });
    return () => { clearInterval(t); sub.remove(); };
  }, [st.session, health]);

  const value = useMemo<Value>(() => ({
    ...st,
    async setBase(u) { const base = cleanUrl(u); await AsyncStorage.setItem('base', base); connect(base, st.session, ended); set((x) => ({ ...x, base })); await health(); },
    setShopGps(on) { AsyncStorage.setItem('shopGps', on ? 'on' : 'off'); set((x) => ({ ...x, shopGps: on })); },
    async signIn(role, body) {
      const r = await request('POST', `/auth/${role}/login`, { body });
      const session: Session = { token: r.token, role: r.role, bdm: r.bdm };
      await vault.set('session', JSON.stringify(session));
      connect(st.base, session, ended);
      await health();
      set((x) => ({ ...x, session, notice: null }));
    },
    async signOut() {
      await request('POST', '/auth/logout').catch(() => {});
      await vault.del('session');
      connect(st.base, null, () => {});
      set((x) => ({ ...x, session: null, notice: null }));
    },
  }), [st, ended, health]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
