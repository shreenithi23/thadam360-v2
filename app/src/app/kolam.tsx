import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { longDay, today } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { GpsCheckinMap } from '@/ui/gps-checkin-map';
import { Primary, T } from '@/ui/kit';
import { color, MARGIN, radius, space } from '@/ui/theme';

export default function CheckInOpening() {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { session } = useSession();
  const { plan } = usePlan();
  const [leaving, setLeaving] = useState(false);

  const screenFade = useRef(new Animated.Value(0)).current;

  const stops: any[] = (plan?.stops ?? []).filter((s: any) => s.state !== 'unavailable');
  const next = stops.find((s) => s.state === 'pending') ?? stops[0];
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
        {/* Header */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandDark}>GPS CHECK-IN · {me?.territory?.toUpperCase() ?? 'TODAY'}</T>
            </View>
            <T v="titleL" c={color.ink} accessibilityRole="header" style={{ marginTop: space.x1 }}>
              வணக்கம்{firstName ? `, ${firstName}` : ''}
            </T>
            <T v="small" c={color.slate} style={{ marginTop: 2 }}>
              {longDay(day)} · {stops.length ? `${doneCount} of ${stops.length} visited` : 'Ready for your beat'}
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

        {/* Animated GPS Check-in Map */}
        <GpsCheckinMap
          shopName={next?.outlet?.name ?? 'Next outlet'}
          distanceM={11}
          accuracyM={12}
          zoneRadiusM={75}
          verdictTitle="Corroborated"
          verdictSubtitle="QR and GPS agree"
        />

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
  footer: { marginTop: 'auto', paddingTop: space.x1 },
});
