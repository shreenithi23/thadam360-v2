import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarPlus, Layers, QrCode, ScanLine, Store } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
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
      {o.also_listed_as?.length > 0 && <Notice icon={Layers} title={`Also on the books as ${o.also_listed_as.map((x: any) => x.code).join(', ')}`} text="Same name, owner and onboarding date, so billing and visits are added together here." />}
      {o.overruled_status && <Notice icon={Store} title={`Marked ${o.overruled_status}, but still buying`} text="The outlet list is out of date. This shop stays in the plan." />}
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
          {(() => {
            const months: any[] = b.billing.months;
            const W = 320, H = 148, padX = 24, padTop = 28, padBot = 28;
            const plotW = W - padX * 2, plotH = H - padTop - padBot;
            const pts = months.map((m, i) => ({
              x: padX + (months.length === 1 ? plotW / 2 : (i / (months.length - 1)) * plotW),
              y: padTop + plotH - (m.amount_paise / peak) * plotH,
              m,
              last: i === months.length - 1,
            }));
            let lineD = `M ${pts[0].x} ${pts[0].y}`;
            for (let i = 1; i < pts.length; i++) {
              const prev = pts[i - 1], curr = pts[i];
              const cx = (prev.x + curr.x) / 2;
              lineD += ` C ${cx} ${prev.y} ${cx} ${curr.y} ${curr.x} ${curr.y}`;
            }
            const areaD = `${lineD} L ${pts[pts.length - 1].x} ${H - padBot} L ${pts[0].x} ${H - padBot} Z`;
            const avgY = b.billing.average_paise ? padTop + plotH - Math.min(1, b.billing.average_paise / peak) * plotH : null;
            return (
              <View style={{ width: '100%' }}>
                <Svg width="100%" height={160} viewBox={`0 0 ${W} ${H}`}>
                  <Defs>
                    <LinearGradient id="billGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0%" stopColor={color.brand} stopOpacity={0.34} />
                      <Stop offset="100%" stopColor={color.brand} stopOpacity={0.02} />
                    </LinearGradient>
                  </Defs>
                  {[0.25, 0.5, 0.75, 1].map((g) => (
                    <Line key={g} x1={padX} y1={padTop + plotH * (1 - g)} x2={W - padX} y2={padTop + plotH * (1 - g)} stroke={color.rule} strokeWidth={1} />
                  ))}
                  {avgY !== null && (
                    <Line x1={padX} y1={avgY} x2={W - padX} y2={avgY} stroke={color.brandDark} strokeOpacity={0.45} strokeWidth={1} strokeDasharray="4 4" />
                  )}
                  <Path d={areaD} fill="url(#billGrad)" />
                  <Path d={lineD} fill="none" stroke="#65A30D" strokeWidth={2.75} strokeLinecap="round" />
                  {pts.map((p) => (
                    <SvgText key={'lbl-' + p.m.month} x={p.x} y={Math.max(14, p.y - 10)} textAnchor="middle" fontSize={10.5} fontWeight={p.last ? '700' : '500'} fill={p.last ? color.brandDark : color.slate}>
                      {p.m.amount_display.replace('₹', '')}
                    </SvgText>
                  ))}
                  {pts.map((p) => (
                    <Circle key={'dot-' + p.m.month} cx={p.x} cy={p.y} r={p.last ? 5.5 : 4} fill={p.last ? color.brand : color.surface} stroke={p.last ? color.night : '#65A30D'} strokeWidth={p.last ? 2.5 : 2} />
                  ))}
                  {pts.map((p) => (
                    <SvgText key={'mo-' + p.m.month} x={p.x} y={H - 8} textAnchor="middle" fontSize={10.5} fontWeight={p.last ? '700' : '500'} fill={p.last ? color.ink : color.slate}>
                      {monthName(p.m.month).slice(0, 3)}
                    </SvgText>
                  ))}
                </Svg>
                <T v="small" c={color.slate} style={{ marginTop: 4 }}>Three-month average before {monthName(b.billing.latest_month)}: {b.billing.average_display}</T>
              </View>
            );
          })()}
        </More>
        <More label="Shop details and dues">
          <Row title="Type" sub={`${TYPE[o.type]}, ${o.town}`} /><Row title="Credit terms" sub={o.credit_days === null ? 'Not recorded' : o.credit_days === 0 ? 'Cash on delivery' : `${o.credit_days} days`} /><Row title="Dues" sub="The amount owed is not in the data" last />
        </More>
        <More label="Past visits">
          {b.recent_findings.map((f: any, i: number) => <Row key={'f' + i} eyebrow={`${f.kind === 'barrier' ? `Barrier, ${CATEGORY[f.category]}` : KIND[f.kind]}, ${dayMonth(f.visit_date)}`} title={f.text} />)}
          {(history.data?.items ?? []).map((v: any) => (
            <Row key={v.id} title={v.at ? dayMonth(istDate(v.at)) : 'No date recorded'} sub={`${v.summary ?? 'No note'}. ${v.bdm_name ?? 'BDM not recorded'}${v.source === 'legacy' ? ', old visit log' : ''}`} onPress={v.source === 'app' && v.status === 'submitted' ? () => router.push(`/visit/${v.id}` as any) : undefined} />))}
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
