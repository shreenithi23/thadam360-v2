import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { message, Offline, recall, remember, request, useSent } from './api';

/** Asking for the plan makes it the first time, so this is a POST with a kept copy. */
export function usePlan() {
  const sent = useSent();
  const [st, set] = useState<{ plan: any; error: string | null; stale: boolean; loading: boolean }>({ plan: null, error: null, stale: false, loading: true });
  const reload = useCallback(async () => {
    set((x) => ({ ...x, loading: true }));
    try {
      const plan = await request('POST', '/plans', { body: {} });
      remember('/plans/today', plan);
      set({ plan, error: null, stale: false, loading: false });
    } catch (e) {
      const old = e instanceof Offline ? await recall('/plans/today') : null;
      set((x) => (old ? { plan: old, error: null, stale: true, loading: false } : { ...x, error: message(e), loading: false }));
    }
  }, []);
  useFocusEffect(useCallback(() => { reload(); }, [reload, sent]));
  return { ...st, reload };
}
