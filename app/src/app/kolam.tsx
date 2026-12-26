import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { longDay, today } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { DailyRouteMap } from '@/ui/daily-route-map';
import { Loading, Primary, Row, Section, T } from '@/ui/kit';
import { color, MARGIN, radius, space } from '@/ui/theme';

export default function RouteOpening() {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { session } = useSession();
  const { plan, loading } = usePlan();
  const [leaving, setLeaving] = useState(false);

  const screenFade = useRef(new Animated.Value(0)).current;

  const stops: any[] = (plan?.stops ?? []).filter((s: any) => s.state !== 'unavailable');
  const me = session?.bdm;
  const firstName = me?.name?.split(' ')[0] ?? '';
  const day = plan?.plan_date ?? today();
  const doneCount = stops.filter((s) => s.state === 'visited').length;

  useEffect(() => {
    Animated.timing(screenFade, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [screenFade]);

  function enterToday() {
    if (leaving) return;
    setLeaving(true);
    Animated.timing(screenFade, {
      toValue: 0,
      duration: 280,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      router.replace('/today');
    });
  }

  return (
    <Animated.View style={[s.root, { opacity: screenFade }]}>
      <ScrollView
        contentContainerStyle={[
          s.content,
          { paddingTop: inset.top + space.x2, paddingBottom: Math.max(inset.bottom, space.x2) },
        ]}
      >
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandDark}>TODAY’S ROUTE · {me?.territory?.toUpperCase() ?? 'FIELD'}</T>
            </View>
            <T v="titleL" c={color.ink} accessibilityRole="header" style={{ marginTop: space.x1 }}>
              வணக்கம்{firstName ? `, ${firstName}` : ''}
            </T>
            <T v="small" c={color.slate} style={{ marginTop: 2 }}>
              {longDay(day)} · {stops.length ? `${doneCount} of ${stops.length} visited · ${((plan?.route_m ?? 0) / 1000).toFixed(1)} km` : 'Preparing today’s stops'}
            </T>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip to today"
            onPress={enterToday}
            style={({ pressed }) => [s.skip, pressed && { opacity: 0.7 }]}
          >
            <T v="smallStrong" c={color.slate}>Skip</T>
          </Pressable>
        </View>

        {loading && !stops.length ? (
          <Loading />
        ) : (
          <DailyRouteMap
            stops={stops}
            territory={me?.territory}
            onOpenStop={(stop) => router.push(`/outlet/${stop.outlet.id}?stop=${stop.id}` as any)}
          />
        )}

        <View style={s.legend}>
          <View style={s.legItem}><View style={[s.dot, { backgroundColor: color.night, borderColor: color.brand, borderWidth: 2 }]} /><T v="small" c={color.slate}>Visited</T></View>
          <View style={s.legItem}><View style={[s.dot, { backgroundColor: color.brand, borderColor: color.night, borderWidth: 1.5 }]} /><T v="small" c={color.slate}>Next stop</T></View>
          <View style={s.legItem}><View style={[s.dot, { backgroundColor: color.red }]} /><T v="small" c={color.slate}>Promise late</T></View>
          <View style={s.legItem}><View style={[s.dot, { backgroundColor: color.surface, borderColor: color.brandDark, borderWidth: 1.5 }]} /><T v="small" c={color.slate}>Upcoming</T></View>
        </View>

        {stops.length > 0 && (
          <Section title="All stops today" right={`${stops.length} locations`}>
            {stops.map((st, i) => (
              <Row
                key={st.id}
                last={i === stops.length - 1}
                title={st.outlet.name}
                sub={st.state === 'visited' ? 'Visited' : st.urgent ? 'Promise late' : st.reason}
                right={st.score}
                left={
                  <View style={[s.badge, st.state === 'visited' && { backgroundColor: color.night }, st.urgent && st.state !== 'visited' && { backgroundColor: color.redSoft }]}>
                    <T v="monoStrong" c={st.state === 'visited' ? color.brandInverse : st.urgent ? color.red : color.brandDark}>
                      {i + 1}
                    </T>
                  </View>
                }
                onPress={() => router.push(`/outlet/${st.outlet.id}?stop=${st.id}` as any)}
              />
            ))}
          </Section>
        )}

        <View style={s.footer}>
          <Primary label="Continue to today" icon={ArrowRight} onPress={enterToday} />
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { flexGrow: 1, paddingHorizontal: MARGIN, gap: space.x2, maxWidth: 680, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.x1 },
  pill: {
    alignSelf: 'flex-start',
    backgroundColor: color.brandSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: color.brandMuted,
  },
  skip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.rule,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  badge: { width: 30, height: 30, borderRadius: 9, backgroundColor: color.brandSoft, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingTop: 4 },
});
