import { useRouter } from 'expo-router';
import { ArrowLeft, Check, ChevronDown, ChevronRight, ChevronUp, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cardShadow, color, glassIcon, MARGIN, radius, space, tones, TOUCH, type, type Tone, type TypeName } from './theme';
import { useTheme } from './theme-context';

export function T({ v = 'body', c, style, ...p }: TextProps & { v?: TypeName; c?: string }) {
  useTheme();
  return <Text {...p} maxFontSizeMultiplier={1.6} style={[type[v], { color: c ?? color.ink }, style]} />;
}
export function Icon({ as: As, size = 20, c }: { as: LucideIcon; size?: number; c?: string }) {
  useTheme();
  return <As size={size} color={c ?? color.ink} strokeWidth={1.85} />;
}

type Press = { label: string; onPress: () => void; icon?: LucideIcon; disabled?: boolean; busy?: boolean };
/** The main action button: rounded pill in vibrant Salesora lime with dark ink. */
export function Primary({ label, onPress, icon, disabled, busy }: Press) {
  useTheme();
  const off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [
        s.button,
        s.primary,
        { backgroundColor: off ? color.disabled : pressed ? color.brandPressed : color.brand },
        off && { shadowOpacity: 0, elevation: 0 },
        pressed && !off && { transform: [{ scale: 0.99 }] },
      ]}>
      <T v="bodyStrong" c={off ? color.slate : color.brandInk} style={s.center}>{label}</T>
      {busy ? <ActivityIndicator color={color.slate} /> : icon && <View><Icon as={icon} c={off ? color.slate : color.brandInk} /></View>}
    </Pressable>
  );
}
export function Secondary({ label, onPress, icon, disabled, inverse }: Press & { inverse?: boolean }) {
  useTheme();
  const fg = disabled ? color.slate : inverse ? color.white : color.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        s.button,
        s.outline,
        inverse
          ? { borderColor: 'rgba(255,255,255,0.22)', backgroundColor: pressed ? color.nightRaised : 'rgba(255,255,255,0.06)' }
          : { borderColor: color.rule, backgroundColor: pressed ? color.subtle : color.surface },
      ]}>
      <T v="bodyStrong" c={fg} style={s.center}>{label}</T>{icon && <Icon as={icon} c={fg} />}
    </Pressable>
  );
}
export function TextButton({ label, onPress, icon, disabled, tone, style }: Press & { tone?: 'danger' | 'inverse'; style?: StyleProp<ViewStyle> }) {
  const fg = disabled ? color.slate : tone === 'danger' ? color.red : tone === 'inverse' ? color.white : color.brandDark;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.textButton, pressed && { opacity: 0.6 }, style]}>
      {icon && <Icon as={icon} c={fg} />}<T v="bodyStrong" c={fg}>{label}</T>
    </Pressable>
  );
}
export function IconButton({ as, label, onPress, c }: { as: LucideIcon; label: string; onPress: () => void; c?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.iconButton, pressed && { opacity: 0.65 }]}>
      <Icon as={as} size={20} c={c ?? color.ink} />
    </Pressable>
  );
}

/** Task screen: soft canvas, rounded card app bar, and floating bottom action dock. */
export function Screen({ eyebrow, title, onBack, right, children, actions, refreshing, onRefresh }: {
  eyebrow?: string; title: string; onBack?: () => void; right?: ReactNode; children: ReactNode; actions?: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  useTheme();
  const inset = useSafeAreaInsets(), router = useRouter();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={[s.fill, { backgroundColor: color.canvas }]}>
      <View style={[s.bar, { backgroundColor: color.canvas, paddingTop: inset.top + 8, paddingBottom: 10 }]}>
        <View style={[s.circleBtn, glassIcon()]}><IconButton as={ArrowLeft} label="Back" onPress={back} /></View>
        <View style={{ flex: 1 }}>
          {eyebrow ? <T v="mono" c={color.slate} numberOfLines={1}>{eyebrow}</T> : null}
          <T v="heading" numberOfLines={1} accessibilityRole="header">{title}</T>
        </View>
        {right}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body} refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={color.brandDark} /> : undefined}>{children}</ScrollView>
      {actions && <View style={[s.actionsOuter, { borderTopColor: color.rule, backgroundColor: color.surface, paddingBottom: Math.max(space.x1, inset.bottom) }]}><View style={s.actions}>{actions}</View></View>}
    </KeyboardAvoidingView>
  );
}
/** Tab root: floating dark hero or clean title above rounded cards, with extra bottom clearance for the floating pill tab bar. */
export function TabScreen({ title, note, header, children, refreshing, onRefresh }: { title?: string; note?: string; header?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  useTheme();
  const inset = useSafeAreaInsets();
  return (
    <View style={[s.fill, { backgroundColor: color.canvas }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 92 + inset.bottom }} refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={color.brandDark} /> : undefined}>
        {header ?? (
          <View style={[s.tabTitle, { paddingTop: inset.top + space.x3 }]}>
            <T v="titleL" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
            {note ? <View style={[s.notePill, { backgroundColor: color.brandSoft }]}><T v="monoStrong" c={color.brandDark}>{note}</T></View> : null}
          </View>
        )}
        <View style={s.tabBody}>{children}</View>
      </ScrollView>
    </View>
  );
}

/** Smooth fade + gentle upward settle on mount, used by cards and sections across the app. */
function Reveal({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 380,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [anim, delay]);
  return (
    <Animated.View style={[style, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Elevated rounded card section. */
export function Section({ title, right, children, first, brand }: { title?: string; right?: ReactNode; children: ReactNode; first?: boolean; brand?: boolean }) {
  const { isDark } = useTheme();
  return (
    <Reveal style={[s.card, { backgroundColor: color.surface, borderColor: isDark ? color.rule : 'rgba(15,24,19,0.05)' }, first && { marginTop: 0 }, brand && { borderColor: isDark ? 'rgba(163,230,53,0.45)' : 'rgba(163,230,53,0.65)', borderWidth: 1.5 }]}>
      {(title || right) && (
        <View style={s.sectionHead}>
          <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
          {typeof right === 'string' ? <T v="mono" c={color.slate}>{right}</T> : right}
        </View>
      )}
      {children}
    </Reveal>
  );
}
/** Collapsible frosted detail card. */
export function More({ label, children, open: start = false }: { label: string; children: ReactNode; open?: boolean }) {
  useTheme();
  const [open, setOpen] = useState(start);
  return (
    <View style={[s.more, { backgroundColor: color.canvas, borderColor: color.rule }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={({ pressed }) => [s.moreHead, pressed && { opacity: 0.7 }]}>
        <T v="bodyStrong" style={{ flex: 1 }}>{label}</T>
        <View style={[s.chevronPill, glassIcon()]}><Icon as={open ? ChevronUp : ChevronDown} size={16} c={color.slate} /></View>
      </Pressable>
      {open && <View style={{ paddingHorizontal: space.x2, paddingBottom: space.x2 }}>{children}</View>}
    </View>
  );
}
export function Row({ title, sub, eyebrow, eyebrowTone = 'neutral', left, right, onPress, last, muted }: {
  title: string; sub?: string | null; eyebrow?: string; eyebrowTone?: Tone; left?: ReactNode; right?: ReactNode; onPress?: () => void; last?: boolean; muted?: boolean;
}) {
  useTheme();
  const body = (<>
    {left}
    <View style={{ flex: 1 }}>
      {eyebrow ? <T v="monoStrong" c={tones[eyebrowTone].fg} style={{ marginBottom: 3 }}>{eyebrow}</T> : null}
      <T v="bodyStrong" c={muted ? color.slate : color.ink}>{title}</T>
      {sub ? <T v="small" c={color.slate}>{sub}</T> : null}
    </View>
    {typeof right === 'string' || typeof right === 'number'
      ? <View style={[s.scorePill, { backgroundColor: color.subtle }]}><T v="smallStrong" c={color.ink}>{right}</T></View>
      : right}
    {onPress && <Icon as={ChevronRight} size={18} c={color.slate} />}
  </>);
  const box = [s.row, { borderBottomColor: color.rule }, last && { borderBottomWidth: 0 }];
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [box, pressed && { backgroundColor: color.canvas, borderRadius: radius.sm, transform: [{ scale: 0.992 }] }]}>{body}</Pressable> : <View style={box}>{body}</View>;
}
export const Tag = ({ label, tone = 'neutral' }: { label: string; tone?: Tone }) => {
  useTheme();
  return <View style={[s.tag, { backgroundColor: tones[tone].bg }]}><T v="monoStrong" c={tones[tone].fg}>{label}</T></View>;
};
export const Tags = ({ children }: { children: ReactNode }) => <View style={s.tags}>{children}</View>;
export function Notice({ icon, title, text, tone = 'brand', action }: { icon: LucideIcon; title: string; text?: string; tone?: Tone; action?: Press }) {
  useTheme();
  return (
    <View accessibilityRole={tone === 'danger' ? 'alert' : undefined} style={[s.notice, { backgroundColor: tones[tone].bg }]}>
      <View style={[s.noticeIcon, glassIcon()]}><Icon as={icon} size={18} c={tones[tone].fg} /></View>
      <View style={{ flex: 1 }}>
        <T v="smallStrong" c={tones[tone].fg}>{title}</T>
        {text ? <T v="small" c={color.ink}>{text}</T> : null}
        {action && <TextButton {...action} style={{ justifyContent: 'flex-start', paddingHorizontal: 0, minHeight: 38 }} />}
      </View>
    </View>
  );
}
export function Field({ label, hint, error, style, ...p }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6, marginBottom: space.x2 }}>
      <T v="smallStrong" c={color.ink}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.slate} {...p} maxFontSizeMultiplier={1.6}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[s.input, type.body, { borderColor: error ? color.red : focus ? color.brand : color.control, color: color.ink, backgroundColor: focus ? color.surface : color.canvas }, focus && { borderWidth: 2, paddingHorizontal: 15 }, p.multiline && { minHeight: 104, textAlignVertical: 'top' }, style]} />
      {error ? <T v="small" c={color.red} accessibilityRole="alert">{error}</T> : hint ? <T v="small" c={color.slate}>{hint}</T> : null}
    </View>
  );
}
export function Choices<V extends string>({ label, value, options, onChange }: { label?: string; value: V | null; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  useTheme();
  return (
    <View style={{ gap: space.x1, marginBottom: space.x2 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label && <T v="smallStrong">{label}</T>}
      <View style={s.choices}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onChange(o.value)}
              style={[s.choice, { borderColor: on ? color.brand : color.rule, backgroundColor: on ? color.brand : color.canvas }]}>
              <T v="smallStrong" c={on ? color.brandInk : color.ink}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
export function Bar({ part, of, c }: { part: number; of: number; c?: string }) {
  useTheme();
  return (
    <View style={{ height: 8, backgroundColor: color.rule, borderRadius: radius.pill, overflow: 'hidden', marginTop: space.x1 }}>
      <View style={{ height: 8, width: `${of ? Math.min(100, (part / of) * 100) : 0}%`, backgroundColor: c ?? color.brand, borderRadius: radius.pill }} />
    </View>
  );
}
/** Rounded frosted bottom sheet. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useTheme();
  const inset = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,23,18,0.58)' }]} onPress={onClose} />
        <View accessibilityViewIsModal style={[s.sheet, { backgroundColor: color.surface, paddingBottom: space.x2 + inset.bottom }]}>
          <View style={[s.handle, { backgroundColor: color.control }]} />
          <View style={s.sheetHead}><T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T><View style={[s.circleBtn, glassIcon()]}><IconButton as={X} label="Close" onPress={onClose} /></View></View>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export const Loading = () => { useTheme(); return <View style={{ padding: space.x4 }}><ActivityIndicator color={color.brandDark} accessibilityLabel="Loading" /></View>; };
export const Empty = ({ text }: { text: string }) => { useTheme(); return <T c={color.slate} style={{ paddingVertical: space.x1 }}>{text}</T>; };
export const Tick = ({ ok }: { ok: boolean }) => {
  useTheme();
  return (
    <View style={[s.tickBadge, glassIcon(), { backgroundColor: ok ? color.greenSoft : color.redSoft }]}>
      <Icon as={ok ? Check : X} size={15} c={ok ? color.green : color.red} />
    </View>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { textAlign: 'center', flexShrink: 1 },
  button: { minHeight: 52, paddingHorizontal: space.x2, paddingVertical: space.x1, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.x1 },
  primary: {
    shadowColor: '#65A30D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 3,
  },
  outline: { minHeight: 48, borderWidth: 1 },
  textButton: { minHeight: TOUCH, paddingHorizontal: space.x1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.x1 },
  iconButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  circleBtn: { width: 42, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: MARGIN, gap: 12 },
  tabTitle: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: MARGIN, paddingBottom: space.x1 },
  notePill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  body: { padding: MARGIN, paddingBottom: space.x4, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  tabBody: { paddingHorizontal: MARGIN, paddingTop: space.x2, gap: 12, width: '100%', maxWidth: 960, alignSelf: 'center' },
  actionsOuter: { borderTopWidth: 1 },
  actions: { paddingHorizontal: MARGIN, paddingTop: space.x1, gap: space.x1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: {
    borderRadius: radius.lg,
    padding: space.x2,
    borderWidth: 1,
    ...cardShadow,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.x1, marginBottom: space.x1 },
  more: {
    borderRadius: radius.md,
    borderWidth: 1,
    marginTop: space.x1,
  },
  moreHead: { minHeight: 50, paddingHorizontal: space.x2, flexDirection: 'row', alignItems: 'center', gap: space.x1 },
  chevronPill: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 60, paddingVertical: 10, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 },
  scorePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  notice: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.md, alignItems: 'flex-start' },
  noticeIcon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  input: { outlineWidth: 0, minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 12 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x1 },
  choice: { minHeight: 44, minWidth: 56, flexGrow: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.pill },
  sheet: { paddingHorizontal: MARGIN, paddingTop: 10, maxHeight: '90%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  handle: { width: 40, height: 4, borderRadius: radius.pill, alignSelf: 'center', marginBottom: 6 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  tickBadge: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
