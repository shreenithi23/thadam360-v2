import { useRouter } from 'expo-router';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { message, send, useApi } from '@/lib/api';
import { clock, plural } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { Empty, Field, IconButton, Loading, More, Primary, Row, Screen, Section, Sheet, T } from '@/ui/kit';
import { color } from '@/ui/theme';

const ACTION: Record<string, string> = { add: 'Added', remove: 'Removed', replace: 'Swapped', reorder: 'Changed the order', mark_unavailable: 'Marked unavailable' };

export default function PlanEdit() {
  const router = useRouter(), { plan, reload, loading, error: loadError } = usePlan();
  const changes = useApi(plan ? `/plans/${plan.id}/changes` : null);
  const [order, setOrder] = useState<any[]>([]), [ask, setAsk] = useState<null | { kind: 'order' } | { kind: 'remove'; stop: any }>(null);
  const [reason, setReason] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const pending = (plan?.stops ?? []).filter((s: any) => s.state === 'pending');
  useEffect(() => { setOrder(pending); }, [plan]);
  const moved = order.some((s, i) => s.id !== pending[i]?.id);
  const move = (i: number, by: number) => setOrder((o) => { const n = [...o]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n; });

  async function save() {
    setBusy(true); setError(null);
    try {
      if (ask!.kind === 'order') await send('PUT', `/plans/${plan.id}/order`, { stop_ids: order.map((s) => s.id), reason }, { version: plan.version });
      else await send('POST', `/plans/${plan.id}/stops/${(ask as any).stop.id}/remove`, { reason }, { version: plan.version });
      setAsk(null); setReason('');
      await reload(); changes.reload();
    } catch (e) { setError(message(e)); }
    setBusy(false);
  }
  return (
    <Screen eyebrow="Today" title="Change the plan" actions={moved ? <Primary label="Save this order" onPress={() => setAsk({ kind: 'order' })} /> : <Primary label="Add an outlet" icon={Plus} onPress={() => router.navigate('/outlets')} />}>
      {!plan ? (loading ? <Loading /> : <Empty text={loadError ?? 'The plan did not load.'} />) : null}
      <Section first title="Stops to go" right={plural(order.length, 'stop')}>
        {order.map((s, i) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 64, borderBottomWidth: 1, borderBottomColor: color.rule }}>
            <T v="bodyStrong" style={{ flex: 1 }}>{s.outlet.name}</T>
            {i > 0 && <IconButton as={ArrowUp} label={`Move ${s.outlet.name} up`} onPress={() => move(i, -1)} />}
            {i < order.length - 1 && <IconButton as={ArrowDown} label={`Move ${s.outlet.name} down`} onPress={() => move(i, 1)} />}
            <IconButton as={Trash2} c={color.red} label={`Remove ${s.outlet.name}`} onPress={() => setAsk({ kind: 'remove', stop: s })} />
          </View>))}
        {plan && !order.length && <Empty text="No stops left to move." />}
      </Section>
      {changes.data?.items.length > 0 && (
        <More label={plural(changes.data.items.length, 'change') + ' today'}>
          {changes.data.items.map((c: any) => <Row key={c.id} title={`${ACTION[c.action]}${c.after?.name || c.before?.name ? ': ' + (c.after?.name ?? c.before?.name) : ''}`} sub={`${clock(c.at)}. ${c.reason}`} />)}
        </More>)}
      <Sheet open={!!ask} title={ask?.kind === 'remove' ? `Remove ${ask.stop.outlet.name}?` : 'Why the new order?'} onClose={() => setAsk(null)}>
        <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Shorter route" maxLength={200} error={error} hint="Your manager sees this with the change." />
        <Primary label={ask?.kind === 'remove' ? 'Remove stop' : 'Save order'} onPress={save} disabled={reason.trim().length < 3} busy={busy} />
      </Sheet>
    </Screen>
  );
}
