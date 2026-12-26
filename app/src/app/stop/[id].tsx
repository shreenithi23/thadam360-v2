import { useLocalSearchParams, useRouter } from 'expo-router';
import { MessageSquare, SearchX } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { message, send, useApi } from '@/lib/api';
import { addDays, dayMonth, today } from '@/lib/format';
import { Choices, Empty, Field, Loading, Notice, Primary, Screen, Section, T, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const WHY = [{ value: 'owner_away', label: 'Owner away' }, { value: 'closed', label: 'Shop closed' }, { value: 'refused', label: 'Refused' }, { value: 'other', label: 'Other' }] as const;

/** Mark a stop unavailable, then swap in somewhere nearby or skip it. */
export default function StopUnavailable() {
  const { id, plan: planId } = useLocalSearchParams<{ id: string; plan: string }>(), router = useRouter(), { data: plan, error: loadError, setData } = useApi(`/plans/${planId}`);
  const stop = plan?.stops.find((s: any) => s.id === id), marked = stop?.state === 'unavailable', url = `/plans/${planId}/stops/${id}`;
  const [code, setCode] = useState<(typeof WHY)[number]['value']>('owner_away'), [note, setNote] = useState(''), [until, setUntil] = useState('');
  const [found, setFound] = useState<any>(null), [pick, setPick] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const near = useApi(marked && !found ? `${url}/alternatives` : null), result = found ?? near.data;
  useEffect(() => { if (result?.alternatives.length && !pick) setPick(result.alternatives[0].outlet.id); }, [result]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(message(e)); } setBusy(false); };
  const mark = () => run(async () => {
    const r = await send('POST', `${url}/unavailable`, { reason_code: code, note: note.trim() || null, until: until || null });
    setFound(r); setData({ ...plan, stops: plan.stops.map((s: any) => (s.id === id ? { ...s, state: 'unavailable' } : s)) });
  });
  const words = WHY.find((w) => w.value === code)!.label;
  const swap = () => run(async () => { await send('POST', `${url}/replace`, { outlet_id: pick, reason: found ? (note.trim().length >= 3 ? `${words}: ${note.trim()}` : words) : 'Stop unavailable' }); router.dismissTo('/today'); });
  if (!stop) return <Screen title="Replace this stop">{loadError ? <Notice icon={SearchX} tone="danger" title="The stop did not load" text={loadError} /> : plan ? <Empty text="This stop is no longer in the plan." /> : <Loading />}</Screen>;
  const chosen = result?.alternatives.find((a: any) => a.outlet.id === pick);

  return (
    <Screen eyebrow={stop.outlet.name} title={marked ? 'Replace this stop' : 'Can’t visit now'}
      actions={marked ? (<>{chosen && <Primary label={`Swap in ${chosen.outlet.name}`} onPress={swap} busy={busy} />}<TextButton label="Skip without replacing" onPress={() => router.dismissTo('/today')} /></>)
        : <Primary label="Find somewhere nearby" onPress={mark} busy={busy} disabled={code === 'other' && !note.trim()} />}>
      {error && <Notice icon={SearchX} tone="danger" title={error} />}
      {!marked ? (<>
        <Choices label="What happened?" value={code} options={[...WHY]} onChange={setCode} />
        <Field label={code === 'other' ? 'What happened?' : 'Note (optional)'} value={note} onChangeText={setNote} placeholder="Back on Friday" maxLength={180} />
        <Choices label="Back when?" value={until} onChange={setUntil} options={[{ value: '', label: 'Not sure' }, { value: addDays(today(), 1), label: 'Tomorrow' }, { value: addDays(today(), 3), label: dayMonth(addDays(today(), 3)) }, { value: addDays(today(), 7), label: dayMonth(addDays(today(), 7)) }]} />
      </>) : (
        <Section first title="Nearby instead">
          {!result && (near.error ? <Empty text={near.error} /> : <Loading />)}
          {result?.tradeoff && <Empty text={result.tradeoff} />}
          <View style={{ gap: space.x1 }} accessibilityRole="radiogroup">
            {result?.alternatives.map((a: any) => {
              const on = a.outlet.id === pick;
              return (
                <Pressable key={a.outlet.id} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setPick(a.outlet.id)}
                  style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space.x1, paddingHorizontal: space.x2, paddingVertical: space.x1, borderRadius: 6, borderWidth: on ? 2 : 1, borderColor: on ? color.brand : color.control, backgroundColor: on ? color.brandSoft : color.canvas }}>
                  <View style={{ flex: 1 }}><T v="bodyStrong">{a.outlet.name}</T><T v="small" c={color.slate}>{a.why}</T></View><T v="heading">{a.score}</T>
                </Pressable>);
            })}
          </View>
        </Section>)}
      <Notice icon={MessageSquare} title="Your change is kept with the plan" text="Your manager sees the original stop, the new one and the reason." />
    </Screen>
  );
}
