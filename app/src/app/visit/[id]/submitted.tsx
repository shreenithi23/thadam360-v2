import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, CalendarCheck, Check, Clock, Store, TrendingUp } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/lib/api';
import { ACK, addDays, dueText, istDate, LABEL, minutes, plural, today } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { Empty, Icon, Loading, Primary, Row, Section, T, Tag, TextButton } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { color, MARGIN, radius, space } from '@/ui/theme';

function isWinBack(s: any) {
  const status = String(s.outlet?.status ?? '').toLowerCase();
  if (status === 'dormant' || status === 'inactive') return true;
  const text = `${s.objective ?? ''} ${s.reason ?? ''}`.toLowerCase();
  return /reactivat|win.?back|dormant|order again|stopped ordering/.test(text);
}

export default function Submitted() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), inset = useSafeAreaInsets();
  const { data: v } = useApi(`/visits/${id}`), { plan } = usePlan(), { session } = useSession();
  const openPromises = useApi('/commitments?status=open,in_progress&limit=100');

  if (!v) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.canvas }}><Loading /></View>;

  const firstName = (v.bdm?.name ?? session?.bdm?.name ?? '').split(' ')[0];

  const day = plan?.plan_date ?? today();
  const tomorrow = addDays(day, 1);
  const stops: any[] = plan?.stops ?? [];
  const active = stops.filter((s: any) => s.state !== 'unavailable');
  const next = active.find((s: any) => s.state === 'pending');
  const k = v.acknowledgment;

  const promises: any[] = openPromises.data?.items ?? [];
  const followUpsToday = promises.filter((c) => {
    const createdToday = c.created_at && istDate(c.created_at) === day;
    return createdToday || Boolean(c.due_date && c.due_date >= day);
  }).length;
  const markedClosed = stops.filter((s) => s.state === 'unavailable').length;
  const dueTomorrow = promises.filter((c) => c.due_date === tomorrow).length;
  const winBacks = stops.filter((s) => s.state !== 'unavailable' && isWinBack(s)).length;

  const outcomes = [
    { icon: CalendarCheck, label: `${plural(followUpsToday, 'follow-up')} scheduled`, tone: color.brandInverse },
    { icon: Store, label: `${plural(markedClosed, 'outlet')} marked closed`, tone: color.nightMuted },
    { icon: Clock, label: `${plural(dueTomorrow, 'promise')} due tomorrow`, tone: '#FCD34D' },
    { icon: TrendingUp, label: `${plural(winBacks, 'win-back opportunity', 'win-back opportunities')} in progress`, tone: '#6EE7B7' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.x3 }}>
        <Night style={{ padding: MARGIN, paddingTop: inset.top + space.x3, paddingBottom: space.x3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
              <Icon as={Check} size={24} c={color.brandInk} />
            </View>
            <View style={{ backgroundColor: 'rgba(163,230,53,0.16)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(163,230,53,0.32)' }}>
              <T v="monoStrong" c={color.brandInverse}>VISIT SAVED</T>
            </View>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x2 }}>நன்றி{firstName ? `, ${firstName}` : ''}!</T>
          <T v="bodyStrong" c={color.brandInverse} style={{ marginTop: 4 }}>Visit submitted</T>
          <T v="small" c={color.nightMuted} style={{ marginTop: 2 }}>{v.outlet.name} saved as {LABEL[v.evidence.label].name.toLowerCase()}.</T>

          <Stats items={[{ value: minutes(v.duration_seconds), label: 'in the shop' }, { value: String(v.commitments.length), label: v.commitments.length === 1 ? 'promise' : 'promises' }, { value: `${active.filter((s: any) => s.state === 'visited').length} of ${active.length}`, label: 'stops done' }]} />

          <View style={{ marginTop: space.x2, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: radius.lg, paddingHorizontal: space.x2, paddingTop: 12, paddingBottom: 6 }}>
            <T v="monoStrong" c={color.nightMuted} style={{ marginBottom: 4 }}>Today’s useful outcomes</T>
            {outcomes.map((o, i) => (
              <View key={o.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i === outcomes.length - 1 ? 0 : 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
                <View style={{ width: 32, height: 32, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon as={o.icon} size={16} c={o.tone} />
                </View>
                <T v="bodyStrong" c={color.white} style={{ flex: 1 }}>{o.label}</T>
              </View>
            ))}
          </View>
        </Night>
        <View style={{ padding: MARGIN }}>
          <Section first title="Now on record" right={k && k.status !== 'expired' ? <Tag label={ACK[k.status]} tone={k.status === 'acknowledged' ? 'positive' : 'warning'} /> : <Tag label="Not confirmed" />}>
            {v.commitments.map((c: any, i: number) => { const d = dueText(c); return <Row key={c.id} last={i === v.commitments.length - 1} eyebrow={d.text} eyebrowTone={d.tone} title={c.description} sub={c.due_date ? 'Reminder at 9:00 the day before' : 'Set a date from the Promises tab'} onPress={() => router.push(`/promise/${c.id}` as any)} />; })}
            {!v.commitments.length && <Empty text="No promises came out of this visit." />}
          </Section>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: MARGIN, paddingTop: space.x1, paddingBottom: Math.max(space.x1, inset.bottom), borderTopWidth: 1, borderTopColor: color.rule, backgroundColor: color.surface }}>
        {next ? <Primary label={`Go to ${next.outlet.name}`} icon={ArrowRight} onPress={() => { router.dismissTo('/today'); router.push(`/outlet/${next.outlet.id}?stop=${next.id}` as any); }} />
          : <Primary label="Back to today" onPress={() => router.dismissTo('/today')} />}
        {next && <TextButton label="Back to today" onPress={() => router.dismissTo('/today')} />}
      </View>
    </View>
  );
}
