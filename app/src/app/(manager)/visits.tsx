import { useRouter } from 'expo-router';
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/lib/api';
import { addDays, clock, EXCEPTION, LABEL, longDay, minutes, today } from '@/lib/format';
import { Calendar } from '@/ui/calendar';
import { Empty, Icon, IconButton, Loading, Notice, Row, Section, Sheet, T, TabScreen, Tag } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { OutletsMap } from '@/ui/outlets-map';
import { color, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';

const PINS: Record<string, { fill: string; stroke: string; dot: string; label: string }> = {
  corroborated: { fill: '#A3E635', stroke: '#0E1712', dot: '#0E1712', label: LABEL.corroborated.name },
  partial: { fill: '#D97706', stroke: '#FFFFFF', dot: '#FFFFFF', label: LABEL.partial.name },
  self_reported: { fill: '#DC2626', stroke: '#FFFFFF', dot: '#FFFFFF', label: LABEL.self_reported.name },
};
const pinLook = (v: any) => PINS[v.label];
const LEGEND = [{ color: '#65A30D', label: LABEL.corroborated.name }, { color: '#D97706', label: LABEL.partial.name }, { color: '#DC2626', label: LABEL.self_reported.name }];

export default function Visits() {
  useTheme();
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const [picked, setDay] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const { data, error, loading, reload } = useApi(`/dashboard/evidence${picked ? `?date=${picked}` : ''}`);
  // Until a day is picked, the server chooses it: today, or the last day with visits in the sample data.
  const day: string = picked ?? data?.date ?? today();
  const items: any[] = data?.items ?? [];
  const look = items.filter((v) => v.label !== 'corroborated' || v.exceptions.length || v.acknowledgment_status === 'disputed');
  const fine = items.filter((v) => !look.includes(v));

  // A shop with no saved location is counted under the map, never drawn at a made-up spot.
  const pins = useMemo(() => (data?.items ?? []).filter((v: any) => typeof v.outlet.lat === 'number' && typeof v.outlet.lng === 'number')
    .map((v: any) => ({ id: v.visit_id, name: `${v.outlet.name}, ${v.bdm.name}`, lat: v.outlet.lat, lng: v.outlet.lng, place: v.outlet.territory, label: v.label })), [data]);
  const pinIds = useMemo(() => new Set<string>(pins.map((p: any) => p.id)), [pins]);
  const unplaced = items.length - pins.length;

  const row = (v: any, i: number, arr: any[]) => (
    <Row
      key={v.visit_id}
      last={i === arr.length - 1}
      title={v.outlet.name}
      onPress={() => router.push(`/visit/${v.visit_id}` as any)}
      right={<Tag label={LABEL[v.label].name} tone={LABEL[v.label].tone} />}
      sub={[
        `${v.bdm.name}, ${clock(v.checkin_at)}`,
        v.status === 'submitted' ? minutes(v.duration_seconds) : 'not submitted',
        ...v.exceptions.map((x: string) => EXCEPTION[x]),
        v.acknowledgment_status === 'disputed' && 'Owner disagrees',
      ].filter(Boolean).join('. ')}
    />
  );

  return (
    <TabScreen
      refreshing={loading && !!data}
      onRefresh={reload}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <T v="small" c={color.nightMuted}>{longDay(day)} · All territories</T>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>EVIDENCE</T>
            </View>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x1 }}>Visits</T>
          <Stats
            items={[
              { value: data ? String(items.length) : '–', label: 'total' },
              { value: data ? String(fine.length) : '–', label: 'proven' },
              { value: data ? String(look.length) : '–', label: 'needs look' },
            ]}
          />
        </Night>
      }
    >
      <View style={[s.dateBar, { backgroundColor: color.surface, borderColor: color.rule }]}>
        <IconButton as={ChevronLeft} label="Day before" onPress={() => setDay(addDays(day, -1))} />
        <Pressable accessibilityRole="button" accessibilityLabel="Pick a date" onPress={() => setPicking(true)} style={({ pressed }) => [s.dateBtn, pressed && { opacity: 0.7 }]}>
          <Icon as={CalendarDays} size={16} c={color.brandDark} />
          <T v="bodyStrong">{longDay(day)}</T>
        </Pressable>
        {day < today() ? <IconButton as={ChevronRight} label="Day after" onPress={() => setDay(addDays(day, 1))} /> : <View style={{ width: 42 }} />}
      </View>

      <Sheet open={picking} title="Pick a date" onClose={() => setPicking(false)}>
        <Calendar value={day} max={today()} onPick={(d) => { setDay(d); setPicking(false); }} />
      </Sheet>

      {!data && (error ? <Notice icon={RefreshCw} tone="danger" title="Visits did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {data && !items.length && <Empty text="No visits on this day." />}
      {pins.length > 0 && (
        <View>
          <OutletsMap allItems={pins} activeIds={pinIds} look={pinLook} legend={LEGEND} noun={['VISIT', 'VISITS']} streets={false} onOpenOutlet={(p) => router.push(`/visit/${p.id}` as any)} />
          {unplaced > 0 && <T v="small" c={color.slate}>{unplaced === 1 ? '1 visit is not on the map. The shop has no saved location.' : `${unplaced} visits are not on the map. Those shops have no saved location.`}</T>}
        </View>
      )}
      {look.length > 0 && <Section first title="Needs a look" right={<Tag label={String(look.length)} tone="warning" />}>{look.map(row)}</Section>}
      {fine.length > 0 && <Section first={!look.length} title="Proven" right={<Tag label={String(fine.length)} tone="positive" />}>{fine.map(row)}</Section>}
    </TabScreen>
  );
}

const s = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pill: {
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1,
  },
  dateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: radius.pill,
  },
});
