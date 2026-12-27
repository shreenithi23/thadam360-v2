import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { T } from './kit';
import { color, radius, space } from './theme';
import { useTheme } from './theme-context';

/** Deep emerald-charcoal hero card with soft lime-green ambient glow. */
export function Night({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  useTheme();
  const [b, setB] = useState({ w: 0, h: 0 });
  return (
    <View style={[s.hero, { backgroundColor: color.night }, style]} onLayout={(e) => setB({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {b.w > 0 && (
        <Svg style={StyleSheet.absoluteFill} width={b.w} height={b.h} pointerEvents="none">
          <Defs>
            <LinearGradient id="heroBase" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#0D1611" />
              <Stop offset="0.6" stopColor="#122119" />
              <Stop offset="1" stopColor="#0A120E" />
            </LinearGradient>
            <RadialGradient id="limeGlow" cx="92%" cy="12%" rx="65%" ry="75%">
              <Stop offset="0" stopColor="#A3E635" stopOpacity="0.34" />
              <Stop offset="0.45" stopColor="#4D7C0F" stopOpacity="0.16" />
              <Stop offset="1" stopColor="#0D1611" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="emeraldGlow" cx="8%" cy="95%" rx="55%" ry="60%">
              <Stop offset="0" stopColor="#10B981" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#0D1611" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width={b.w} height={b.h} fill="url(#heroBase)" />
          <Rect width={b.w} height={b.h} fill="url(#limeGlow)" />
          <Rect width={b.w} height={b.h} fill="url(#emeraldGlow)" />
          <Circle cx={b.w * 0.92} cy={b.h * 0.14} r={Math.max(b.w, b.h) * 0.28} stroke="#A3E635" strokeOpacity="0.12" strokeWidth={1} fill="none" />
          <Circle cx={b.w * 0.92} cy={b.h * 0.14} r={Math.max(b.w, b.h) * 0.42} stroke="#A3E635" strokeOpacity="0.06" strokeWidth={1} fill="none" />
        </Svg>
      )}
      {children}
    </View>
  );
}

/** Frosted KPI tiles nested inside a dark hero card. */
export function Stats({ items }: { items: { value: string; label: string }[] }) {
  return (
    <View style={s.stats}>
      {items.map((i, n) => (
        <View key={i.label} accessible style={[s.statCard, n === 0 && s.statAccent]}>
          <T v="titleM" c={n === 0 ? color.brandInverse : color.white}>{i.value}</T>
          <T v="mono" c={color.nightMuted} numberOfLines={1}>{i.label}</T>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { overflow: 'hidden', borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  stats: { flexDirection: 'row', gap: space.x1, marginTop: space.x2 },
  statCard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 2,
  },
  statAccent: {
    backgroundColor: 'rgba(163,230,53,0.11)',
    borderColor: 'rgba(163,230,53,0.28)',
  },
});
