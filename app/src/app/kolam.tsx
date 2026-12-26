import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { longDay, today } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { Loading, Primary, T } from '@/ui/kit';
import { color, MARGIN, radius, space } from '@/ui/theme';

type Pt = { x: number; y: number; r: number; stop: any; idx: number; visited: boolean; next: boolean; late: boolean };

/** Projects real (lat, lng) into SVG space with a gentle organic kolam fallback and anti-overlap nudging. */
function layoutStops(stops: any[], w: number, h: number): Pt[] {
  if (!stops.length || w <= 0 || h <= 0) return [];
  const padX = 48;
  const padY = 58;
  const innerW = Math.max(100, w - padX * 2);
  const innerH = Math.max(120, h - padY * 2);

  const scores = stops.map((s) => Number(s.score ?? 50));
  const minScore = Math.min(...scores), maxScore = Math.max(...scores);
  const radiusOf = (score: number) => {
    if (maxScore === minScore) return 18;
    const t = (score - minScore) / (maxScore - minScore);
    return Math.round(14 + t * 9);
  };

  const withGeo = stops.every((s) => typeof s.outlet?.lat === 'number' && typeof s.outlet?.lng === 'number');
  const lats = withGeo ? stops.map((s) => s.outlet.lat as number) : [];
  const lngs = withGeo ? stops.map((s) => s.outlet.lng as number) : [];
  const spanLat = withGeo ? Math.max(...lats) - Math.min(...lats) : 0;
  const spanLng = withGeo ? Math.max(...lngs) - Math.min(...lngs) : 0;
  const usableGeo = withGeo && (spanLat > 0.0005 || spanLng > 0.0005);

  const firstPendingIdx = stops.findIndex((s) => s.state === 'pending');

  const raw: Pt[] = stops.map((stop, idx) => {
    let x: number;
    let y: number;
    if (usableGeo) {
      const minLng = Math.min(...lngs), maxLat = Math.max(...lats);
      const nx = spanLng > 0.0005 ? (stop.outlet.lng - minLng) / spanLng : 0.5;
      const ny = spanLat > 0.0005 ? (maxLat - stop.outlet.lat) / spanLat : 0.5;
      x = padX + nx * innerW;
      y = padY + ny * innerH;
    } else {
      // Gentle kolam wave when coordinates are absent or tightly clustered
      const t = stops.length === 1 ? 0.5 : idx / (stops.length - 1);
      x = padX + t * innerW;
      y = h / 2 + Math.sin(idx * 1.45 + 0.6) * (innerH * 0.34);
    }
    const r = radiusOf(Number(stop.score ?? 50));
    return {
      x,
      y,
      r,
      stop,
      idx,
      visited: stop.state === 'visited',
      next: idx === firstPendingIdx,
      late: Boolean(stop.urgent) && stop.state !== 'visited',
    };
  });

  // Gentle repulsion pass so numbered kolam dots never overlap each other
  for (let iter = 0; iter < 18; iter++) {
    for (let i = 0; i < raw.length; i++) {
      for (let j = i + 1; j < raw.length; j++) {
        const a = raw[i], b = raw[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.r + b.r + 34;
        if (dist < minDist) {
          const push = (minDist - dist) / 2;
          const ux = dx / dist, uy = dy / dist;
          a.x = Math.min(w - padX, Math.max(padX, a.x - ux * push));
          a.y = Math.min(h - padY, Math.max(padY, a.y - uy * push));
          b.x = Math.min(w - padX, Math.max(padX, b.x + ux * push));
          b.y = Math.min(h - padY, Math.max(padY, b.y + uy * push));
        }
      }
    }
  }

  return raw;
}

/** Smooth alternating S-curve path connecting two consecutive kolam dots. */
function curveBetween(a: Pt, b: Pt, idx: number) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const bend = Math.min(54, Math.max(22, dist * 0.28)) * (idx % 2 === 0 ? -1 : 1);
  const cx = mx - (dy / dist) * bend;
  const cy = my + (dx / dist) * bend;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

/** Traditional diamond-petal loop drawn around a visited kolam dot. */
function petalPath(x: number, y: number, r: number) {
  const p = r + 14;
  return `M ${x} ${y - p} Q ${x + p * 0.72} ${y - p * 0.28} ${x + p} ${y} Q ${x + p * 0.72} ${y + p * 0.28} ${x} ${y + p} Q ${x - p * 0.72} ${y + p * 0.28} ${x - p} ${y} Q ${x - p * 0.72} ${y - p * 0.28} ${x} ${y - p} Z`;
}

export default function KolamOpening() {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { session } = useSession();
  const { plan, loading } = usePlan();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [leaving, setLeaving] = useState(false);

  const fadeIn = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(18)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const screenFade = useRef(new Animated.Value(1)).current;

  const stops: any[] = useMemo(() => (plan?.stops ?? []).filter((s: any) => s.state !== 'unavailable'), [plan?.stops]);
  const pts = useMemo(() => layoutStops(stops, box.w, box.h), [stops, box.w, box.h]);
  const me = session?.bdm;
  const firstName = me?.name?.split(' ')[0] ?? '';
  const day = plan?.plan_date ?? today();
  const doneCount = stops.filter((s) => s.state === 'visited').length;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(rise, { toValue: 0, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [fadeIn, rise, pulse]);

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

  function openStop(p: Pt) {
    if (leaving) return;
    router.push(`/outlet/${p.stop.outlet.id}?stop=${p.stop.id}` as any);
  }

  const nextPt = pts.find((p) => p.next);

  return (
    <Animated.View style={[s.root, { opacity: screenFade }]}>
      {/* Background ambient glow */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="kbg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#0A120E" />
            <Stop offset="0.55" stopColor="#101D16" />
            <Stop offset="1" stopColor="#080F0B" />
          </LinearGradient>
          <RadialGradient id="kglow" cx="80%" cy="18%" rx="65%" ry="50%">
            <Stop offset="0" stopColor="#A3E635" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#0A120E" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="kbot" cx="20%" cy="85%" rx="55%" ry="45%">
            <Stop offset="0" stopColor="#10B981" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#0A120E" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#kbg)" />
        <Rect width="100%" height="100%" fill="url(#kglow)" />
        <Rect width="100%" height="100%" fill="url(#kbot)" />
      </Svg>

      <Animated.View style={[s.content, { paddingTop: inset.top + space.x2, paddingBottom: Math.max(inset.bottom, space.x2), opacity: fadeIn, transform: [{ translateY: rise }] }]}>
        {/* Header */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>KOLAM ROUTE · {me?.territory?.toUpperCase() ?? 'TODAY'}</T>
            </View>
            <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x1 }}>
              வணக்கம்{firstName ? `, ${firstName}` : ''}
            </T>
            <T v="small" c={color.nightMuted} style={{ marginTop: 2 }}>
              {longDay(day)} · {stops.length ? `${doneCount} of ${stops.length} visited` : 'Preparing today’s route'}
            </T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Skip to today" onPress={enterToday} style={({ pressed }) => [s.skip, pressed && { opacity: 0.7 }]}>
            <T v="smallStrong" c={color.nightMuted}>Skip</T>
          </Pressable>
        </View>

        {/* Kolam Route Canvas */}
        <View style={s.canvasCard} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {loading && !pts.length ? (
            <View style={s.center}><Loading /></View>
          ) : !pts.length ? (
            <View style={s.center}>
              <T v="heading" c={color.white}>No stops on today’s kolam</T>
              <T v="small" c={color.nightMuted} style={{ marginTop: 4, textAlign: 'center' }}>
                Add an outlet from the Outlets tab to begin drawing your route.
              </T>
            </View>
          ) : (
            <>
              <Svg width={box.w} height={box.h}>
                {/* Connecting kolam curves */}
                {pts.slice(0, -1).map((p, i) => {
                  const n = pts[i + 1];
                  const doneSegment = p.visited && n.visited;
                  const activeSegment = p.visited && n.next;
                  return (
                    <Path
                      key={`seg-${p.stop.id}`}
                      d={curveBetween(p, n, i)}
                      fill="none"
                      stroke={doneSegment || activeSegment ? color.brand : '#4B6B58'}
                      strokeWidth={doneSegment || activeSegment ? 3 : 2.25}
                      strokeDasharray={doneSegment || activeSegment ? undefined : '5 8'}
                      strokeLinecap="round"
                      opacity={doneSegment || activeSegment ? 0.92 : 0.85}
                    />
                  );
                })}

                {/* Visited petals & dots */}
                {pts.map((p) => {
                  const fill = p.visited ? '#1E3A2A' : p.late ? '#7F1D1D' : p.next ? '#92400E' : '#26342C';
                  const stroke = p.visited ? color.brand : p.late ? '#F87171' : p.next ? '#FBBF24' : '#647D6E';
                  const labelColor = p.visited ? color.brandInverse : p.next ? '#FCD34D' : p.late ? '#FCA5A5' : color.nightMuted;
                  const caption = p.visited ? 'Visited' : p.next ? 'Next stop' : p.late ? 'Promise late' : null;
                  const captionAbove = p.y > box.h * 0.55;
                  return (
                    <G key={p.stop.id}>
                      {p.visited && (
                        <Path
                          d={petalPath(p.x, p.y, p.r)}
                          fill="rgba(163,230,53,0.08)"
                          stroke={color.brand}
                          strokeWidth={2}
                        />
                      )}
                      <Circle cx={p.x} cy={p.y} r={p.r} fill={fill} stroke={stroke} strokeWidth={p.next || p.visited || p.late ? 2 : 1.5} />
                      <SvgText x={p.x} y={p.y + 5} fontSize={13} fontWeight="600" fill={color.white} textAnchor="middle">
                        {p.idx + 1}
                      </SvgText>
                      {caption && (
                        <SvgText
                          x={p.x}
                          y={captionAbove ? p.y - p.r - (p.visited ? 22 : 12) : p.y + p.r + (p.visited ? 30 : 20)}
                          fontSize={12}
                          fontWeight="600"
                          fill={labelColor}
                          textAnchor="middle"
                        >
                          {caption}
                        </SvgText>
                      )}
                    </G>
                  );
                })}
              </Svg>

              {/* Pulsing halo on Next stop */}
              {nextPt && (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: nextPt.x - (nextPt.r + 14),
                    top: nextPt.y - (nextPt.r + 14),
                    width: (nextPt.r + 14) * 2,
                    height: (nextPt.r + 14) * 2,
                    borderRadius: radius.pill,
                    borderWidth: 2,
                    borderColor: '#FBBF24',
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.08] }),
                    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.32] }) }],
                  }}
                />
              )}

              {/* Transparent tap targets for every stop dot */}
              {pts.map((p) => (
                <Pressable
                  key={`tap-${p.stop.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Stop ${p.idx + 1}: ${p.stop.outlet.name}`}
                  onPress={() => openStop(p)}
                  style={{
                    position: 'absolute',
                    left: p.x - Math.max(24, p.r + 8),
                    top: p.y - Math.max(24, p.r + 8),
                    width: Math.max(48, (p.r + 8) * 2),
                    height: Math.max(48, (p.r + 8) * 2),
                    borderRadius: radius.pill,
                  }}
                />
              ))}
            </>
          )}
        </View>

        {/* Legend & CTA */}
        <View style={s.footer}>
          <T v="small" c={color.nightMuted} style={{ textAlign: 'center', marginBottom: space.x2 }}>
            Solid line and petal: done. Dotted line: still to visit.{'\n'}Bigger dot: higher priority score. Tap any dot to open its brief.
          </T>
          <Primary label="Continue to today" icon={ArrowRight} onPress={enterToday} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.night },
  content: { flex: 1, paddingHorizontal: MARGIN, gap: space.x2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.x1 },
  pill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(163,230,53,0.14)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
  skip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  canvasCard: {
    flex: 1,
    minHeight: 280,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.x3 },
  footer: { paddingTop: 4 },
});
