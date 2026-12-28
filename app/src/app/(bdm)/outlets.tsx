import { useRouter } from 'expo-router';
import { ChevronRight, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/lib/api';
import { dayMonth, istDate, trendTag } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Choices, Empty, Field, Icon, Loading, Notice, Section, T, TabScreen, Tag } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { OutletsMap } from '@/ui/outlets-map';
import { color, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';

const FILTERS = [{ value: '', label: 'All' }, { value: 'dormant', label: 'Stopped' }, { value: 'declining', label: 'Declining' }, { value: 'growing', label: 'Growing' }];

function dotColor(o: any) {
  if (o.trend === 'dormant') return color.red;
  if (o.trend === 'declining') return '#D97706';
  if (o.trend === 'growing') return '#65A30D';
  return color.slate;
}

export default function Outlets() {
  useTheme();
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { session } = useSession();
  const [text, setText] = useState('');
  const [trend, setTrend] = useState('');

  // Fetch once and filter instantaneously in memory so the map never reloads or jumps.
  const { data, error, loading, reload } = useApi('/outlets?limit=100');
  const allItems: any[] = data?.items ?? [];
  const q = text.trim().toLowerCase();

  const counts = useMemo(() => ({
    stopped: allItems.filter((o) => o.trend === 'dormant').length,
    declining: allItems.filter((o) => o.trend === 'declining').length,
    growing: allItems.filter((o) => o.trend === 'growing').length,
  }), [allItems]);

  const items = useMemo(() => {
    return allItems.filter((o) => {
      if (trend && o.trend !== trend) return false;
      if (q && !`${o.name ?? ''} ${o.code ?? ''} ${(o.also_listed_as ?? []).map((x: any) => x.code).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allItems, trend, q]);

  const activeIds = useMemo(() => new Set(items.map((o) => o.id)), [items]);

  return (
    <TabScreen
      refreshing={loading && !!data}
      onRefresh={reload}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <T v="small" c={color.nightMuted}>{session?.bdm?.territory ?? 'Territory'} · {allItems.length} outlets</T>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>LIVE MAP</T>
            </View>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x1 }}>Outlets</T>
          <Stats
            items={[
              { value: data ? String(counts.stopped) : '–', label: 'stopped' },
              { value: data ? String(counts.declining) : '–', label: 'declining' },
              { value: data ? String(counts.growing) : '–', label: 'growing' },
            ]}
          />
        </Night>
      }
    >
      <View style={[s.controls, { backgroundColor: color.surface, borderColor: color.rule }]}>
        <Field label="Search" value={text} onChangeText={setText} placeholder="Name or outlet code" autoCorrect={false} />
        <Choices value={trend} options={FILTERS} onChange={setTrend} />
      </View>

      {data && allItems.length > 0 && (
        <OutletsMap
          allItems={allItems}
          activeIds={activeIds}
          onOpenOutlet={(o) => router.push(`/outlet/${o.id}` as any)}
        />
      )}

      {data && items.length > 0 && (
        <Section title="Matching outlets" right={`${items.length} shown`}>
          {items.map((o: any, i: number) => {
            const tag = trendTag(o);
            const visitedText = o.status === 'closed' ? 'Closed' : o.last_visit_at ? dayMonth(istDate(o.last_visit_at)) : 'Never';
            return (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                accessibilityLabel={`${o.name}, ${tag.label}, last visit ${visitedText}`}
                onPress={() => router.push(`/outlet/${o.id}` as any)}
                style={({ pressed }) => [s.row, { borderBottomColor: color.rule }, i === items.length - 1 && { borderBottomWidth: 0 }, pressed && { backgroundColor: color.canvas }]}
              >
                <View style={[s.dot, { backgroundColor: dotColor(o) }]} />
                <T v="smallStrong" numberOfLines={1} style={s.name}>{o.name}</T>
                <Tag label={tag.label} tone={tag.tone} />
                <T v="mono" c={color.slate} numberOfLines={1} style={s.date}>{visitedText}</T>
                <Icon as={ChevronRight} size={16} c={color.slate} />
              </Pressable>
            );
          })}
        </Section>
      )}

      {data && !items.length && <Empty text={q ? `No outlet matches “${text.trim()}”.` : 'No outlets in this group.'} />}
      {!data && (error ? <Notice icon={Search} tone="danger" title="Outlets did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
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
  controls: {
    borderRadius: radius.lg,
    padding: space.x2,
    paddingBottom: 6,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 50,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderRadius: 8,
  },
  dot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  name: { flex: 1, minWidth: 100 },
  date: { width: 64, textAlign: 'right', flexShrink: 0 },
});
