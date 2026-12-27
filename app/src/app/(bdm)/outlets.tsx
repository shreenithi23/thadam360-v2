import { useRouter } from 'expo-router';
import { ArrowUpRight, Calendar, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApi } from '@/lib/api';
import { dayMonth, istDate, trendTag } from '@/lib/format';
import { Choices, Empty, Field, Icon, Loading, Notice, T, TabScreen, Tag } from '@/ui/kit';
import { OutletsMap } from '@/ui/outlets-map';
import { cardShadow, color, glassIcon, radius, space } from '@/ui/theme';

const FILTERS = [{ value: '', label: 'All' }, { value: 'dormant', label: 'Stopped' }, { value: 'declining', label: 'Declining' }, { value: 'growing', label: 'Growing' }];

function initials(name: string) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase() || 'O';
}

function accentOf(o: any) {
  if (o.trend === 'dormant') return { bar: color.red, bg: color.redSoft, fg: color.red };
  if (o.trend === 'declining') return { bar: '#D97706', bg: color.amberSoft, fg: color.amber };
  if (o.trend === 'growing') return { bar: color.brand, bg: color.brandSoft, fg: color.brandDark };
  return { bar: color.control, bg: color.subtle, fg: color.slate };
}

export default function Outlets() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [trend, setTrend] = useState('');

  // Fetch once and filter instantaneously in memory so the map never reloads or jumps.
  const { data, error, loading, reload } = useApi('/outlets?limit=100');
  const allItems: any[] = data?.items ?? [];
  const q = text.trim().toLowerCase();

  const items = useMemo(() => {
    return allItems.filter((o) => {
      if (trend && o.trend !== trend) return false;
      if (q && !`${o.name ?? ''} ${o.code ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allItems, trend, q]);

  const activeIds = useMemo(() => new Set(items.map((o) => o.id)), [items]);

  return (
    <TabScreen title="Outlets" refreshing={loading && !!data} onRefresh={reload}>
      <Field label="Search" value={text} onChangeText={setText} placeholder="Name or outlet code" autoCorrect={false} />
      <Choices value={trend} options={FILTERS} onChange={setTrend} />
      {data && allItems.length > 0 && (
        <OutletsMap
          allItems={allItems}
          activeIds={activeIds}
          onOpenOutlet={(o) => router.push(`/outlet/${o.id}` as any)}
        />
      )}

      {data && items.length > 0 && (
        <View style={s.gridWrap}>
          <View style={s.gridHead}>
            <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>Matching outlets</T>
            <T v="mono" c={color.slate}>{items.length} shown</T>
          </View>
          <View style={s.grid}>
            {items.map((o: any) => {
              const a = accentOf(o);
              const tag = trendTag(o);
              const visitedText = o.status === 'closed' ? 'Closed' : o.last_visit_at ? dayMonth(istDate(o.last_visit_at)) : 'Never visited';
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${o.name}, ${tag.label}, last visit ${visitedText}`}
                  onPress={() => router.push(`/outlet/${o.id}` as any)}
                  style={({ pressed }) => [s.tile, pressed && { transform: [{ scale: 0.985 }], opacity: 0.9 }]}
                >
                  <View style={[s.topAccent, { backgroundColor: a.bar }]} />
                  <View style={s.tileTop}>
                    <View style={[s.avatar, { backgroundColor: a.bg }]}>
                      <T v="smallStrong" c={a.fg}>{initials(o.name)}</T>
                    </View>
                    <View style={s.arrowBtn}>
                      <Icon as={ArrowUpRight} size={15} c={color.slate} />
                    </View>
                  </View>
                  <T v="bodyStrong" numberOfLines={2} style={s.name}>{o.name}</T>
                  <View style={s.tileBottom}>
                    <Tag label={tag.label} tone={tag.tone} />
                    <View style={s.meta}>
                      <Icon as={Calendar} size={13} c={color.slate} />
                      <T v="mono" c={color.slate} numberOfLines={1}>{visitedText}</T>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {data && !items.length && <Empty text={q ? `No outlet matches “${text.trim()}”.` : 'No outlets in this group.'} />}
      {!data && (error ? <Notice icon={Search} tone="danger" title="Outlets did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
    </TabScreen>
  );
}

const s = StyleSheet.create({
  gridWrap: { gap: 10 },
  gridHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexBasis: 240,
    flexGrow: 1,
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15,24,19,0.06)',
    overflow: 'hidden',
    padding: space.x2,
    paddingTop: 14,
    gap: 10,
    ...cardShadow,
  },
  topAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3.5,
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon(),
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon('rgba(242,245,243,0.75)'),
  },
  name: { minHeight: 42 },
  tileBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 'auto',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: color.rule,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
