import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { T } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const DRAW_MS = 800; // time to draw the logo and show the name
const HOLD_MS = 200; // pause before fading
const FADE_MS = 250; // cross-fade into the first page
const RING = 2 * Math.PI * 320;
const TRAIL = 620;    // a little longer than the S-shaped path
const USE_NATIVE = Platform.OS !== 'web';

/** 0 → 1 between `from` and `to`, eased out. */
const step = (t: number, from: number, to: number) => {
  const p = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return 1 - Math.pow(1 - p, 3);
};

/** In a browser every refresh restarts the app, so the logo plays once per tab. */
export function introSeen() {
  if (Platform.OS !== 'web') return false;
  try { const seen = sessionStorage.getItem('intro') === 'seen'; sessionStorage.setItem('intro', 'seen'); return seen; } catch { return false; }
}

export function Intro({ onDone }: { onDone: () => void }) {
  const [t, setT] = useState(0);
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const leaving = useRef(false);

  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: FADE_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: USE_NATIVE }),
      Animated.timing(scale, { toValue: 1.04, duration: FADE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: USE_NATIVE }),
    ]).start(() => onDone());
  }

  useEffect(() => {
    let frame = 0, timer: ReturnType<typeof setTimeout> | undefined, alive = true;
    const hold = () => { timer = setTimeout(leave, HOLD_MS); };
    const draw = () => {
      const start = Date.now();
      const tick = () => {
        const now = Math.min(DRAW_MS, Date.now() - start);
        setT(now);
        if (now < DRAW_MS) frame = requestAnimationFrame(tick); else hold();
      };
      tick();
    };
    // People who turn off animations see the finished logo straight away.
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (!alive) return;
      if (reduce) { setT(DRAW_MS); hold(); } else draw();
    });
    return () => { alive = false; cancelAnimationFrame(frame); clearTimeout(timer); };
  }, []);

  const ring = step(t, 0, 400), trail = step(t, 220, 620), dots = step(t, 530, 670), words = step(t, 440, 800);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.root, { opacity, transform: [{ scale }], zIndex: 100 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Skip introduction" onPress={leave} style={s.fill}>
        <Svg width={168} height={168} viewBox="0 0 1024 1024">
          <Circle
            cx={512} cy={512} r={320} fill="none" stroke={color.brand} strokeWidth={48}
            strokeDasharray={`${RING} ${RING}`} strokeDashoffset={RING * (1 - ring)}
            rotation={135} origin="512, 512"
          />
          {trail > 0 && (
            <Path
              d="M 332 692 Q 390 420 512 512 T 692 332"
              fill="none" stroke={color.brandMuted} strokeWidth={44} strokeLinecap="round"
              strokeDasharray={`${TRAIL} ${TRAIL}`} strokeDashoffset={TRAIL * (1 - trail)}
            />
          )}
          <Circle cx={332} cy={692} r={62 * step(t, 150, 290)} fill={color.brand} />
          <Circle cx={692} cy={332} r={62 * dots} fill={color.brand} />
          <Circle cx={512} cy={512} r={76 * dots} fill={color.night} stroke={color.brand} strokeWidth={44 * dots} />
          <Circle cx={512} cy={512} r={24 * dots} fill={color.brand} />
        </Svg>
        <Animated.View style={{ alignItems: 'center', marginTop: space.x3, opacity: words, transform: [{ translateY: 14 * (1 - words) }] }}>
          <T v="display" c={color.white} accessibilityRole="header" style={{ letterSpacing: 0 }}>தடம்360</T>
          <T v="body" c={color.nightMuted} style={{ marginTop: space.x1, textAlign: 'center' }}>Every visit leaves a mark.</T>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { backgroundColor: color.night },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
