import { Tabs, useRouter } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T } from './kit';
import { cardShadow, color, MARGIN, radius, space } from './theme';
import { useTheme } from './theme-context';

export function TabNav({ tabs }: { tabs: { name: string; label: string; icon: LucideIcon }[] }) {
  const { isDark } = useTheme();
  const inset = useSafeAreaInsets(), router = useRouter();
  return (
    <Tabs screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: color.canvas } }}
      tabBar={({ state }) => (
        <View style={[s.outer, { paddingBottom: Math.max(inset.bottom, space.x1) }]}>
          <View accessibilityRole="tablist" style={[s.bar, { backgroundColor: Platform.OS === 'web' ? (isDark ? 'rgba(18,27,22,0.88)' : 'rgba(14,23,18,0.82)') : color.night, borderColor: isDark ? 'rgba(163,230,53,0.18)' : 'rgba(255,255,255,0.16)' }]}>
            {tabs.map((t) => {
              const at = state.routes.findIndex((r) => r.name === t.name), on = state.index === at;
              const fg = on ? color.brandInk : color.nightMuted;
              return (
                <Pressable key={t.name} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => router.navigate(`/${t.name}` as any)}
                  style={({ pressed }) => [s.item, on && { backgroundColor: color.brand }, pressed && { transform: [{ scale: 0.95 }], opacity: 0.9 }]}>
                  <Icon as={t.icon} size={19} c={fg} />
                  <T v="tab" c={fg} numberOfLines={1}>{t.label}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}>
      {tabs.map((t) => <Tabs.Screen key={t.name} name={t.name} />)}
    </Tabs>
  );
}

const s = StyleSheet.create({
  outer: {
    backgroundColor: 'transparent',
    paddingHorizontal: MARGIN,
    paddingTop: space.x1,
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  bar: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 6,
    gap: 4,
    borderWidth: 1,
    ...cardShadow,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(18px) saturate(180%)',
          WebkitBackdropFilter: 'blur(18px) saturate(180%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 12px 28px rgba(14,23,18,0.28)',
        } as any)
      : {}),
  },
  item: {
    flex: 1,
    height: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  active: {
    backgroundColor: color.brand,
  },
});
