import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarPlus, QrCode, ScanLine, Store } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { message, recall, send, useApi } from '@/lib/api';
import { CATEGORY, dayMonth, dueText, FACTOR, istDate, KIND, monthName, plural, trendTag, TYPE } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Bar, Empty, Field, Loading, More, Notice, Primary, Row, Screen, Section, Sheet, T, Tag, TextButton } from '@/ui/kit';
import { cardShadow, color, radius, space } from '@/ui/theme';

export default function Brief() {
  const { id, stop } = useLocalSearchParams<{ id: string; stop?: string }>(), router = useRouter(), { session } = useSession(), bdm = session?.role === 'bdm';
  const { data: b, error, loading, reload } = useApi(`/outlets/${id}/brief`), history = useApi(`/outlets/${id}/visits?limit=10`);
  const [adding, setAdding] = useState(false), [reason, setReason] = useState(''), [addError, setAddError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (!b) return <Screen title="Outlet brief">{error ? <Notice icon={Store} tone="danger" title="The brief did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />}</Screen>;
  const o = b.outlet, trend = trendTag(o), peak = Math.max(1, ...b.billing.months.map((m: any) => m.amount_paise));

  async function add() {
    setBusy(true); setAddError(null);
    try {
      const plan = await send('POST', '/plans', {});
      await send('POST', `/plans/${plan.id}/stops`, { outlet_id: id, reason }, { version: plan.version });
      setAdding(false); router.navigate('/today');
    } catch (e) { setAddError(message(e)); }
    setBusy(false);
  }
  async function away() { const p = await recall('/plans/today'); if (p) router.push(`/stop/${stop}?plan=${p.id}` as any); }

  return (
    <Screen eyebrow={`Code ${o.code}`} title="Outlet brief" refreshing={loading} onRefresh={reload}
      actions={bdm ? (<>
        <Primary label="Scan QR to check in" icon={ScanLine} onPress={() => router.push(`/scan?outlet=${id}${stop ? `&stop=${stop}` : ''}` as any)} />
        {stop ? <TextButton label="Shop closed or owner away" onPress={away} /> : <TextButton label="Add to today’s plan" icon={CalendarPlus} onPress={() => setAdding(true)} />}
      </>) : undefined}>
      <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.x2, borderWidth: 1, borderColor: 'rgba(15,24,19,0.05)', ...cardShadow }}>
        <T v="titleM" accessibilityRole="header">{o.name}</T>
        <T v="small" c={color.slate} style={{ marginTop: 4 }}>{b.objective}.</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.x2, paddingTop: space.x1, borderTopWidth: 1, borderTopColor: color.rule }}>
          <View><T v="titleM">{b.billing.latest_display}</T><T v="mono" c={color.slate}>{monthName(b.billing.latest_month)} billing</T></View>
          <Tag {...trend} />
        </View>
      </View>
      {o.status !== 'active' && <Notice icon={Store} tone="warning" title={o.status === 'closed' ? 'This shop is closed' : `Unavailable until ${dayMonth(o.unavailable_until)}`} />}
      {o.shares_location_with > 0 && <Notice icon={QrCode} title={`Shares a building with ${plural(o.shares_location_with, 'outlet')}`} text="GPS cannot tell them apart here, so scan this counter’s sticker." />}

      <Section title="Talk about">
        {b.talking_points.map((t: any, i: number) => <Row key={i} title={t.text} sub={t.why} left={<View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: color.brandSoft, alignItems: 'center', justifyContent: 'center' }}><T v="monoStrong" c={color.brandDark}>{i + 1}</T></View>} last={i === b.talking_points.length - 1} />)}
      </Section>
      {b.open_commitments.length > 0 && (
        <Section title="Open promises">
          {b.open_commitments.map((c: any, i: number) => { const d = dueText(c); return <Row key={c.id} eyebrow={d.text} eyebrowTone={d.tone} title={c.description} last={i === b.open_commitments.length - 1} onPress={() => router.push(`/promise/${c.id}` as any)} />; })}
        </Section>)}
      <View style={{ gap: 6 }}>
        <More label={`Why it scores ${b.score.total}`}>
          {b.score.breakdown.map((f: any) => (
            <View key={f.factor} style={{ paddingVertical: space.x1 }}>
              <View style={{ flexDirection: 'row' }}><T v="small" style={{ flex: 1 }}>{FACTOR[f.factor]}</T><T v="mono" c={color.slate}>{f.points}/{f.max}</T></View>
              <Bar part={f.points} of={f.max} /><T v="small" c={color.slate} style={{ marginTop: 4 }}>{f.why}</T>
            </View>))}
        </More>
        <More label="Six months of billing">
          <View style={{ flexDirection: 'row', gap: space.x1, height: 128, alignItems: 'flex-end' }}>
            {b.billing.months.map((m: any, i: number) => (
              <View key={m.month} accessible accessibilityLabel={`${monthName(m.month)} ${m.amount_display}`} style={{ flex: 1, alignItems: 'center' }}>
                <T v="mono" c={i === 5 ? color.brandDark : color.slate} style={{ fontSize: 11 }}>{m.amount_display.replace('₹', '')}</T>
                <View style={{ width: '100%', height: Math.max(4, (m.amount_paise / peak) * 88), marginTop: 4, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: i === 5 ? color.brand : color.brandMuted }} />
                <T v="mono" c={color.slate}>{monthName(m.month).slice(0, 3)}</T>
              </View>))}
          </View>
          <T v="small" c={color.slate} style={{ marginTop: space.x1 }}>Three-month average before {monthName(b.billing.latest_month)}: {b.billing.average_display}</T>
        </More>
        <More label="Shop details and dues">
          <Row title="Type" sub={`${TYPE[o.type]}, ${o.town}`} /><Row title="Dues" sub="Not in the data yet" last />
        </More>
        <More label="Past visits">
          {b.recent_findings.map((f: any, i: number) => <Row key={'f' + i} eyebrow={`${f.kind === 'barrier' ? `Barrier, ${CATEGORY[f.category]}` : KIND[f.kind]}, ${dayMonth(f.visit_date)}`} title={f.text} />)}
          {(history.data?.items ?? []).map((v: any) => (
            <Row key={v.id} title={v.at ? dayMonth(istDate(v.at)) : 'No date recorded'} sub={`${v.summary ?? 'No note'}. ${v.bdm_name ?? 'BDM not recorded'}${v.source === 'legacy' ? ', old visit log' : ''}`} onPress={v.source === 'fieldiq' && v.status === 'submitted' ? () => router.push(`/visit/${v.id}` as any) : undefined} />))}
          {history.data?.items.length === 0 && <Empty text="Never visited." />}
        </More>
      </View>
      <Sheet open={adding} title={`Add ${o.name}`} onClose={() => setAdding(false)}>
        <Field label="Why add it today?" value={reason} onChangeText={setReason} placeholder="Owner called asking for stock" maxLength={200} error={addError} hint="Your manager sees this with the plan." />
        <Primary label="Add to today’s plan" onPress={add} disabled={reason.trim().length < 3} busy={busy} />
      </Sheet>
    </Screen>
  );
}
