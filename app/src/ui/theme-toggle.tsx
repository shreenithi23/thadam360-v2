import { Monitor, Moon, Sun } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Section, T } from './kit';
import { color, radius, space, type ThemePreference } from './theme';
import { useTheme } from './theme-context';

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function ThemeSection() {
  const { preference, mode, setPreference } = useTheme();
  return (
    <Section title="Appearance" right={mode === 'dark' ? 'dark mode' : 'light mode'}>
      <View style={s.row} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {OPTIONS.map((o) => {
          const on = preference === o.value;
          const fg = on ? color.brandInk : color.ink;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => setPreference(o.value)}
              style={({ pressed }) => [
                s.pill,
                {
                  borderColor: on ? color.brand : color.rule,
                  backgroundColor: on ? color.brand : color.canvas,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Icon as={o.icon} size={15} c={fg} />
              <T v="smallStrong" c={fg}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.x1 },
  pill: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
