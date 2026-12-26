// One client for the Thadam360 API. Reads are kept on the phone for when signal
// drops. Visit writes wait in an ordered outbox and carry a stable
// Idempotency-Key, so sending one twice changes nothing.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any, public current?: any) { super(message); }
}
export class Offline extends Error { constructor() { super('No connection. Try again when you have signal.'); } }
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export type Session = { token: string; role: 'bdm' | 'manager'; bdm?: { id: string; code: string; name: string; territory: string } };
let base = '', session: Session | null = null, onSignedOut = () => {};
export const connect = (url: string, s: Session | null, signedOut: () => void) => { base = url; session = s; onSignedOut = signedOut; };
export const owner = () => session?.bdm?.id ?? session?.role ?? 'none';

type Options = { body?: any; key?: string; version?: number };
export async function request(method: string, path: string, o: Options = {}): Promise<any> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20_000), used = session?.token;
  let res: Response, text: string;
  try {
    res = await fetch(base + (path.startsWith('/health') ? path : '/api/v1' + path), {
      method, signal: ctl.signal,
      headers: {
        ...(used && { Authorization: `Bearer ${used}` }), ...(o.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(o.key && { 'Idempotency-Key': o.key }), ...(o.version !== undefined && { 'If-Match': String(o.version) }),
      },
      ...(o.body !== undefined && { body: JSON.stringify(o.body) }),
    });
    text = await res.text();
  } catch { throw new Offline(); } finally { clearTimeout(timer); }
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { throw new ApiError(res.status, 'bad_reply', 'That address did not answer like a Thadam360 server'); }
  if (res.ok) return data;
  if (res.status === 401 && data?.error?.code === 'unauthenticated' && used && used === session?.token) onSignedOut();
  throw new ApiError(res.status, data?.error?.code ?? 'internal', data?.error?.message ?? 'Something went wrong', data?.error?.details, data?.current);
}

// ---- Reads, with the last good copy kept on the phone ----
const cacheKey = (path: string) => `cache:${owner()}:${path}`;
export const remember = (path: string, data: any) => AsyncStorage.setItem(cacheKey(path), JSON.stringify(data)).catch(() => {});
export async function recall(path: string) { const t = await AsyncStorage.getItem(cacheKey(path)); return t ? JSON.parse(t) : null; }
export async function read<D = any>(path: string): Promise<{ data: D; stale: boolean }> {
  try {
    const data = await request('GET', path);
    remember(path, data);
    return { data, stale: false };
  } catch (e) {
    const old = e instanceof Offline ? await recall(path) : null;
    if (old) return { data: old, stale: true };
    throw e;
  }
}
/** Loads when the screen comes into view, and again on reload(). */
export function useApi<D = any>(path: string | null) {
  const [st, set] = useState<{ path: string | null; data: D | null; error: string | null; stale: boolean; loading: boolean }>({ path: null, data: null, error: null, stale: false, loading: true });
  const turn = useRef(0), sent = useSent();
  const reload = useCallback(async () => {
    if (!path) return;
    const mine = ++turn.current;
    set((x) => ({ ...x, loading: true }));
    try {
      const r = await read<D>(path);
      if (mine === turn.current) set({ path, ...r, error: null, loading: false });
    } catch (e) {
      if (mine === turn.current) set((x) => ({ path, data: x.path === path ? x.data : null, stale: x.stale, error: message(e), loading: false }));
    }
  }, [path]);
  useFocusEffect(useCallback(() => { reload(); return () => { turn.current++; }; }, [reload, sent]));
  const fresh = st.path === path;
  return { data: fresh ? st.data : null, error: fresh ? st.error : null, stale: fresh && st.stale, loading: st.loading, reload, setData: (data: D) => set((x) => ({ ...x, path, data })) };
}

// ---- Outbox ----
export type Waiting = { key: string; owner: string; method: string; path: string; body: any; label: string; at: string; error?: string };
let box: Waiting[] = [], loaded: Promise<void> | null = null, running: Promise<void> | null = null, sentCount = 0;
const listeners = new Set<() => void>();
const save = async () => { box = [...box]; listeners.forEach((l) => l()); await AsyncStorage.setItem('outbox', JSON.stringify(box)); };
const load = () => (loaded ??= AsyncStorage.getItem('outbox').then((t) => { box = t ? JSON.parse(t) : []; listeners.forEach((l) => l()); }));
const mine = () => box.filter((w) => w.owner === owner() && !w.error);

export function useOutbox() {
  const all = useSyncExternalStore((l) => { listeners.add(l); load(); return () => listeners.delete(l); }, () => box, () => box);
  return { waiting: all.filter((w) => w.owner === owner() && !w.error), failed: all.filter((w) => w.owner === owner() && w.error) };
}
/** Goes up when waiting updates have been sent, so the screen in view loads again. */
export const useSent = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => sentCount, () => sentCount);
export const dismiss = async (key: string) => { box = box.filter((w) => w.key !== key); await save(); };

/** Sends what is waiting, in order. Stops at the first sign of no signal. */
export async function flush(): Promise<void> {
  await load();
  if (running) return running;
  // Cleared with .finally on the promise, not inside it: with nothing to send, the function ends before `running` is set.
  running = (async () => {
    let sent = 0;
    for (let next = mine()[0]; next; next = mine()[0]) {
      const w = next;
      try { await request(w.method, w.path, { body: w.body, key: w.key }); box = box.filter((x) => x.key !== w.key); sent++; }
      catch (e) {
        if (!(e instanceof ApiError) || e.status === 401 || e.status === 429 || e.status >= 500) return;
        box = box.map((x) => (x.key === w.key ? { ...x, error: e.message } : x)); // Shown on the Me tab, never dropped silently.
      }
      if (sent && !mine().length) sentCount++;
      await save();
    }
  })().finally(() => { running = null; });
  return running;
}
/** A write that needs an answer now. */
export async function send(method: string, path: string, body?: any, o: { key?: string; version?: number } = {}) {
  await flush();
  if (mine().length) throw new Offline(); // Earlier writes must land first.
  return request(method, path, { body, key: o.key ?? Crypto.randomUUID(), version: o.version });
}
/** Uploads a recorded audio clip as base64 JSON to avoid RN FormData hangs. */
export async function uploadAudio(path: string, uri: string, language: 'ta' | 'en' | 'mixed' = 'mixed'): Promise<any> {
  const isWebm = /\.webm(\?|$)/i.test(uri), isWav = /\.wav(\?|$)/i.test(uri);
  const mime_type = isWebm ? 'audio/webm' : isWav ? 'audio/wav' : 'audio/mp4';
  const blob = await (await fetch(uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read audio file.'));
    reader.onerror = () => reject(new Error('Could not read audio file.'));
    reader.readAsDataURL(blob);
  });
  const audio_base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  return request('POST', path, { body: { audio_base64, mime_type, language } });
}
/** A write that can wait for signal. Returns null when it was queued. */
export async function sendOrQueue(method: string, path: string, body: any, label: string) {
  const key = Crypto.randomUUID();
  try { return await send(method, path, body, { key }); } catch (e) {
    if (!(e instanceof Offline)) throw e;
    box = [...box, { key, owner: owner(), method, path, body, label, at: new Date().toISOString() }];
    await save();
    return null;
  }
}
