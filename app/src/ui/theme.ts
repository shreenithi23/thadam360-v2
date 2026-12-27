import { Platform, type ViewStyle } from 'react-native';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'light' | 'dark' | 'system';

export const lightPalette = {
  // Salesora-inspired light mist canvas with crisp elevated white cards
  canvas: '#F2F5F3',
  surface: '#FFFFFF',
  subtle: '#E9EFEA',
  // Deep emerald-charcoal hero & frosted dark cards
  night: '#0E1712',
  nightRaised: '#16241C',
  nightRule: '#26382E',
  nightMuted: '#99B0A2',
  // Vibrant lime-green accent system
  brand: '#A3E635',
  brandPressed: '#8ED41F',
  brandSoft: '#ECFCCB',
  brandMuted: '#D9F99D',
  brandDark: '#3F6212',
  brandInk: '#0D1510',
  brandInverse: '#BEF264',
  // Neutrals & controls
  disabled: '#DFE5E1',
  ink: '#0F1813',
  slate: '#5C6D63',
  white: '#FFFFFF',
  rule: '#E4EBE6',
  control: '#C9D4CD',
  // Balanced status accents
  green: '#15803D',
  greenSoft: '#DCFCE7',
  amber: '#B45309',
  amberSoft: '#FEF3C7',
  red: '#DC2626',
  redSoft: '#FEE2E2',
};

export const darkPalette: typeof lightPalette = {
  // Deep obsidian-emerald canvas with lifted dark cards
  canvas: '#0A100D',
  surface: '#121B16',
  subtle: '#1A2720',
  // Even deeper hero framing
  night: '#060A08',
  nightRaised: '#111A15',
  nightRule: '#24352B',
  nightMuted: '#8DA697',
  // Vibrant lime-green accent pops on dark
  brand: '#A3E635',
  brandPressed: '#8ED41F',
  brandSoft: 'rgba(163,230,53,0.16)',
  brandMuted: 'rgba(163,230,53,0.28)',
  brandDark: '#BEF264',
  brandInk: '#0D1510',
  brandInverse: '#BEF264',
  // Neutrals & controls
  disabled: '#1F2B24',
  ink: '#EDF4EF',
  slate: '#94A99C',
  white: '#FFFFFF',
  rule: '#213028',
  control: '#304439',
  // Status accents tuned for dark contrast
  green: '#4ADE80',
  greenSoft: 'rgba(74,222,128,0.16)',
  amber: '#FBBF24',
  amberSoft: 'rgba(251,191,36,0.16)',
  red: '#F87171',
  redSoft: 'rgba(248,113,113,0.16)',
};

export const color = { ...lightPalette };
let currentMode: ThemeMode = 'light';
export const getThemeMode = () => currentMode;

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const cardShadow = {
  shadowColor: '#0E1712',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.06,
  shadowRadius: 16,
  elevation: 3,
} as const;

/** Translucent liquid-glass treatment for icon badges (frosted blur + specular highlight on web). */
export function glassIcon(tint?: string): ViewStyle {
  const dark = currentMode === 'dark';
  const bg = tint ?? (dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.58)');
  const border = dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.72)';
  return {
    backgroundColor: bg,
    borderWidth: 1,
    borderColor: border,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: dark ? 0.25 : 0.1,
    shadowRadius: 10,
    elevation: 2,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(12px) saturate(165%)',
          WebkitBackdropFilter: 'blur(12px) saturate(165%)',
          boxShadow: dark
            ? 'inset 0 1px 0 rgba(255,255,255,0.16), 0 4px 12px rgba(0,0,0,0.3)'
            : 'inset 0 1px 0 rgba(255,255,255,0.85), inset 0 -1px 0 rgba(14,23,18,0.06), 0 4px 12px rgba(14,23,18,0.09)',
        } as any)
      : {}),
  };
}

/** 8dp grid, with a 4dp half step for text pairs. */
export const space = { half: 4, x1: 8, x2: 16, x3: 24, x4: 32 };
export const MARGIN = 16;
export const TOUCH = 48;

const regular = 'InterTight_400Regular', medium = 'InterTight_500Medium', mono = 'GeistMono_400Regular', monoStrong = 'GeistMono_500Medium';
export const type = {
  display: { fontFamily: medium, fontSize: 38, lineHeight: 42, letterSpacing: -1.2 },
  titleL: { fontFamily: medium, fontSize: 28, lineHeight: 34, letterSpacing: -0.7 },
  titleM: { fontFamily: medium, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  heading: { fontFamily: medium, fontSize: 17, lineHeight: 23, letterSpacing: -0.2 },
  body: { fontFamily: regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: medium, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: regular, fontSize: 13, lineHeight: 19 },
  smallStrong: { fontFamily: medium, fontSize: 13, lineHeight: 19 },
  tab: { fontFamily: medium, fontSize: 11, lineHeight: 14 },
  mono: { fontFamily: mono, fontSize: 11, lineHeight: 15 },
  monoStrong: { fontFamily: monoStrong, fontSize: 11, lineHeight: 15 },
} as const;
export type TypeName = keyof typeof type;
export type Tone = 'neutral' | 'brand' | 'positive' | 'warning' | 'danger';
export const tones: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: color.subtle, fg: color.slate },
  brand: { bg: color.brandSoft, fg: color.brandDark },
  positive: { bg: color.greenSoft, fg: color.green },
  warning: { bg: color.amberSoft, fg: color.amber },
  danger: { bg: color.redSoft, fg: color.red },
};

/** Apply the active theme palette in-place so all reads of `color` and `tones` update immediately. */
export function applyTheme(mode: ThemeMode) {
  currentMode = mode;
  const p = mode === 'dark' ? darkPalette : lightPalette;
  Object.assign(color, p);
  tones.neutral = { bg: p.subtle, fg: p.slate };
  tones.brand = { bg: p.brandSoft, fg: p.brandDark };
  tones.positive = { bg: p.greenSoft, fg: p.green };
  tones.warning = { bg: p.amberSoft, fg: p.amber };
  tones.danger = { bg: p.redSoft, fg: p.red };
}
