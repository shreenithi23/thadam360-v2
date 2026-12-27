import { useRouter } from 'expo-router';
import { ArrowRight, Calendar, Check, ChevronRight, CloudOff, Layers, MapPinOff, Navigation, Pencil, Play, RefreshCw, Sparkles, Store, X } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi, useOutbox } from '@/lib/api';
import { VISITS } from '@/lib/checkin';
import { clock, daysBetween, dayMonth, istDate, km, longDay, plural, today, trendTag, TYPE } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { Bar, Empty, Icon, IconButton, Loading, More, Notice, Primary, Row, Section, T, TabScreen, Tag, Tags, TextButton } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { color, glassIcon, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';

function visitHref(v: { id: string; status: string }) { return v.status === 'submitted' ? `/visit/${v.id}` : `/visit/${v.id}/work`; }

export default function Today() {
  useTheme();
  const router = useRouter(), inset = useSafeAreaInsets(), { session } = useSession(), { plan, error, stale, loading, reload } = usePlan();
  const visits = useApi(VISITS), late = useApi('/commitments?overdue=true&status=open,in_progress&limit=100');
  const { waiting } = useOutbox(), me = session!.bdm!;
  const refresh = () => { reload(); visits.reload(); late.reload(); };

  const stops: any[] = plan?.stops ?? [], active = stops.filter((s) => s.state !== 'unavailable');
  const unfinished = (visits.data?.items ?? []).filter((v: any) => v.bdm.id === me.id && v.status !== 'submitted');
  const pending = stops.filter((s) => s.state === 'pending' && !unfinished.some((v: any) => v.plan_stop_id === s.id));
  const [next, ...rest] = pending, done = stops.filter((s) => s.state === 'visited'), skipped = stops.filter((s) => s.state === 'unavailable');
  const lateCount = late.data?.items.length ?? 0, day = plan?.plan_date ?? today();
  const num = (s: any) => String(stops.indexOf(s) + 1).padStart(2, '0');

  return (
    <TabScreen refreshing={loading && !!plan} onRefresh={refresh} header={
      <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T v="small" c={color.nightMuted}>{me.territory} · {longDay(day)}</T>
          <View style={{ backgroundColor: 'rgba(163,230,53,0.16)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(163,230,53,0.32)' }}>
            <T v="monoStrong" c={color.brandInverse}>ACTIVE</T>
          </View>
        </View>
        <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x1 }}>வணக்கம், {me.name.split(' ')[0]}</T>
        <Bar part={done.length} of={Math.max(active.length, 1)} c={color.brand} />
        <Stats items={[{ value: `${done.length} of ${active.length}`, label: 'visited' }, { value: `${((plan?.route_m ?? 0) / 1000).toFixed(1)} km`, label: 'route' }, { value: String(lateCount), label: lateCount === 1 ? 'promise late' : 'promises late' }]} />
      </Night>}>
      {(stale || waiting.length > 0) && <Notice icon={CloudOff} tone="warning" title={waiting.length ? `${plural(waiting.length, 'update')} waiting to send` : 'No connection'} text={waiting.length ? 'Saved on this phone. They send by themselves when you have signal.' : 'This is the last plan this phone loaded.'} />}
      {unfinished.map((v: any) => (
        <Section key={v.id} first brand>
          <T v="monoStrong" c={color.brandDark}>{v.status === 'auto_closed' ? 'Closed after 4 hours, not submitted' : `Visit open since ${clock(v.checkin_at)}`}</T>
          <T v="titleM" style={{ marginVertical: space.x1 }}>{v.outlet.name}</T>
          <Primary label="Continue this visit" icon={Play} onPress={() => router.push(visitHref(v) as any)} />
          <View style={{ height: space.x3 }} />
        </Section>))}
      {!plan ? (loading ? <Loading /> : <Notice icon={RefreshCw} tone="danger" title="The plan did not load" text={error ?? undefined} action={{ label: 'Try again', onPress: refresh }} />) : null}
      {next && (
        <Section first={!unfinished.length} brand>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Tag label={`${num(next)} · Next stop`} tone="brand" /></View>
          <T v="titleL" style={{ marginTop: space.x1 }}>{next.outlet.name}</T>
          <T c={color.slate} style={{ marginBottom: space.x1 }}>{next.objective}.</T>
          <Tags><Tag {...trendTag(next.outlet)} />{next.urgent && <Tag label="Late promise" tone="danger" />}{next.outlet.shares_location_with > 0 && <Tag label="Shared building" />}</Tags>
          <View style={{ height: space.x2 }} />
          <Primary label="Open brief" icon={ArrowRight} onPress={() => router.push(`/outlet/${next.outlet.id}?stop=${next.id}` as any)} />
          <More label="More about this stop">
            <View style={s.stopGrid}>
              <View style={[s.stopTile, { backgroundColor: color.surface, borderColor: color.rule }]}>
                <View style={[s.stopIcon, { backgroundColor: color.brandSoft }]}>
                  <Icon as={Sparkles} size={16} c={color.brandDark} />
                </View>
                <T v="mono" c={color.slate}>WHY TODAY</T>
                <T v="bodyStrong">{next.reason}</T>
              </View>
              <View style={[s.stopTile, { backgroundColor: color.surface, borderColor: color.rule }]}>
                <View style={[s.stopIcon, { backgroundColor: color.subtle }]}>
                  <Icon as={Store} size={16} c={color.ink} />
                </View>
                <T v="mono" c={color.slate}>SHOP TYPE</T>
                <T v="bodyStrong">{TYPE[next.outlet.type]}</T>
              </View>
              <View style={[s.stopTile, { backgroundColor: color.surface, borderColor: color.rule }]}>
                <View style={[s.stopIcon, { backgroundColor: color.amberSoft }]}>
                  <Icon as={Calendar} size={16} c={color.amber} />
                </View>
                <T v="mono" c={color.slate}>LAST VISIT</T>
                <T v="bodyStrong">{next.outlet.last_visit_at ? `${plural(daysBetween(istDate(next.outlet.last_visit_at), day), 'day')} ago` : 'Never'}</T>
                {next.outlet.last_visit_at && <T v="small" c={color.slate}>{dayMonth(istDate(next.outlet.last_visit_at))}</T>}
              </View>
              <View style={[s.stopTile, { backgroundColor: color.surface, borderColor: color.rule }]}>
                <View style={[s.stopIcon, { backgroundColor: color.greenSoft }]}>
                  <Icon as={Navigation} size={16} c={color.green} />
                </View>
                <T v="mono" c={color.slate}>DISTANCE</T>
                <T v="bodyStrong">{next.distance_from_previous_m === null ? 'First stop' : km(next.distance_from_previous_m)}</T>
                {next.distance_from_previous_m !== null && <T v="small" c={color.slate}>from previous stop</T>}
              </View>
            </View>
          </More>
        </Section>)}
      {plan && !pending.length && !unfinished.length && (
        <Section first brand>
          <T v="titleL" accessibilityRole="header">இன்றைய வேலை முடிந்தது!</T>
          <T v="heading" c={color.brandDark} style={{ marginTop: 4, marginBottom: space.x1 }}>All stops done</T>
          <Empty text={stops.length ? 'You can still visit any outlet from the Outlets tab.' : 'No outlet needs a visit today. Add one from the Outlets tab.'} />
        </Section>
      )}
      {rest.length > 0 && (
        <Section title="After this" right={<IconButton as={Pencil} label="Change the plan" onPress={() => router.push('/plan-edit')} />}>
          {rest.map((s, i) => <Row key={s.id} last={i === rest.length - 1} title={s.outlet.name} sub={s.reason} left={<View style={{ backgroundColor: color.brandSoft, borderRadius: radius.sm, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}><T v="monoStrong" c={color.brandDark}>{num(s)}</T></View>} onPress={() => router.push(`/outlet/${s.outlet.id}?stop=${s.id}` as any)} />)}
        </Section>)}
      {plan && rest.length === 0 && <TextButton label="Change the plan" icon={Pencil} onPress={() => router.push('/plan-edit')} />}
      {done.length + skipped.length > 0 && (
        <Section title="Finished" right={plural(done.length, 'visit')}>
          {[...done, ...skipped].map((s, i, all) => {
            const ok = s.state === 'visited';
            return <Row key={s.id} last={i === all.length - 1} muted title={s.outlet.name} sub={ok ? (s.visit ? `Visited ${clock(s.visit.checkin_at)}` : 'Visited') : 'Unavailable today'} left={<Icon as={ok ? Check : X} c={ok ? color.green : color.red} />}
              onPress={ok ? (s.visit ? () => router.push(`/visit/${s.visit.id}` as any) : undefined) : () => router.push(`/stop/${s.id}?plan=${plan.id}` as any)} />;
          })}
        </Section>)}
      {plan?.left_out.length > 0 && (() => {
        const left: any[] = plan.left_out;
        const kindOf = (why: string) =>
          /no known location/i.test(why) ? 'nogps' : /km from/i.test(why) ? 'far' : 'full';
        const counts = {
          full: left.filter((o) => kindOf(o.why) === 'full').length,
          far: left.filter((o) => kindOf(o.why) === 'far').length,
          nogps: left.filter((o) => kindOf(o.why) === 'nogps').length,
        };
        const meta = {
          full: { icon: Layers, bg: color.subtle, fg: color.slate, tag: 'Plan full' },
          far: { icon: Navigation, bg: color.amberSoft, fg: color.amber, tag: 'Too far' },
          nogps: { icon: MapPinOff, bg: color.redSoft, fg: color.red, tag: 'No GPS' },
        };
        return (
          <More label={`${plural(left.length, 'outlet')} left out today`}>
            <View style={s.summaryRow}>
              {counts.full > 0 && <Tag label={`${counts.full} plan full`} tone="neutral" />}
              {counts.far > 0 && <Tag label={`${counts.far} too far`} tone="warning" />}
              {counts.nogps > 0 && <Tag label={`${counts.nogps} no GPS`} tone="danger" />}
            </View>
            <View style={s.leftGrid}>
              {left.map((o: any) => {
                const k = kindOf(o.why), m = meta[k];
                const shortWhy = k === 'far' ? o.why.replace(" from today's group", ' away').replace(' from today’s group', ' away') : m.tag;
                return (
                  <Pressable
                    key={o.outlet_id}
                    accessibilityRole="button"
                    onPress={() => router.push(`/outlet/${o.outlet_id}` as any)}
                    style={({ pressed }) => [s.leftCard, { backgroundColor: color.surface, borderColor: color.rule }, pressed && { opacity: 0.78, transform: [{ scale: 0.985 }] }]}
                  >
                    <View style={[s.leftIcon, { backgroundColor: m.bg }]}>
                      <Icon as={m.icon} size={15} c={m.fg} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T v="smallStrong" numberOfLines={1}>{o.name}</T>
                      <T v="mono" c={m.fg} numberOfLines={1}>{shortWhy}</T>
                    </View>
                    <Icon as={ChevronRight} size={16} c={color.slate} />
                  </Pressable>
                );
              })}
            </View>
          </More>
        );
      })()}
    </TabScreen>
  );
}

const s = StyleSheet.create({
  stopGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  stopTile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  stopIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    ...glassIcon(),
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  leftGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  leftCard: {
    flexBasis: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  leftIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon(),
  },
});
