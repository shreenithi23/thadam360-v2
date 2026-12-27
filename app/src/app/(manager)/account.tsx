import { useRouter } from 'expo-router';
import { CircleCheck, LogOut, QrCode, SlidersHorizontal, Store, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { message, send } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Icon, More, Notice, Row, Secondary, Section, T, TabScreen } from '@/ui/kit';
import { Night } from '@/ui/night';
import { color, glassIcon, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';
import { ThemeSection } from '@/ui/theme-toggle';

const JOBS = [
  ['overdue', 'Mark late promises'],
  ['reminders', 'Log reminders that are due'],
  ['auto_close', 'Close visits open for 4 hours'],
  ['expire_acks', 'Expire old owner links'],
];

export default function Account() {
  useTheme();
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { signOut, base } = useSession();
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run([job, label]: string[]) {
    setBusy(true);
    try {
      const { result } = await send('POST', `/admin/jobs/${job}/run`);
      const n = Object.values(result).reduce((sum: number, v: any) => sum + (typeof v === 'number' ? v : 0) + (Array.isArray(v) && !('reminders_logged' in result) ? v.length : 0), 0);
      setDone(`${label}: ${n} changed`);
    } catch (e) {
      setDone(message(e));
    }
    setBusy(false);
  }

  return (
    <TabScreen
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <View style={s.avatar}>
              <T v="heading" c={color.brandInverse}>MG</T>
            </View>
            <View style={{ flex: 1 }}>
              <T v="titleL" c={color.white} accessibilityRole="header">Manager</T>
              <T v="small" c={color.nightMuted}>Shared sign-in · All territories</T>
            </View>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>ADMIN</T>
            </View>
          </View>
        </Night>
      }
    >
      <Section first title="Controls">
        <Row
          title="Add a shop"
          sub="Create a new outlet and generate its QR sticker"
          left={<View style={[s.toolIcon, { backgroundColor: color.brandSoft }]}><Icon as={Store} size={17} c={color.brandDark} /></View>}
          onPress={() => router.push('/add-outlet')}
        />
        <Row
          title="Add a BDM"
          sub="Register a new field rep with sign-in code and PIN"
          left={<View style={[s.toolIcon, { backgroundColor: color.greenSoft }]}><Icon as={UserPlus} size={17} c={color.green} /></View>}
          onPress={() => router.push('/add-bdm')}
        />
        <Row
          title="Reissue a sticker"
          sub="Replace a lost or copied counter sticker"
          left={<View style={[s.toolIcon, { backgroundColor: color.amberSoft }]}><Icon as={QrCode} size={17} c={color.amber} /></View>}
          onPress={() => router.push('/sticker')}
        />
        <Row
          last
          title="Planning rules"
          sub="Score weights, plan size and GPS limits"
          left={<View style={[s.toolIcon, { backgroundColor: color.subtle }]}><Icon as={SlidersHorizontal} size={17} c={color.ink} /></View>}
          onPress={() => router.push('/settings')}
        />
      </Section>

      <ThemeSection />

      <More label="Run a scheduled job now">
        <View style={{ gap: space.x1 }}>
          {done && <Notice icon={CircleCheck} tone="neutral" title={done} />}
          {JOBS.map((j) => <Secondary key={j[0]} label={j[1]} disabled={busy} onPress={() => run(j)} />)}
        </View>
      </More>

      <More label="Server address">
        <T v="smallStrong">{base}</T>
        <T v="small" c={color.slate} style={{ marginTop: 4 }}>Sign out to change it.</T>
      </More>

      <View style={s.footer}>
        <Secondary label="Sign out" icon={LogOut} onPress={signOut} />
        <T v="mono" c={color.slate} style={{ textAlign: 'center', marginTop: space.x1 }}>தடம்360 · v2.0.0</T>
      </View>
    </TabScreen>
  );
}

const s = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.42)',
  },
  pill: {
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
  toolIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon(),
  },
  footer: { marginTop: space.x1, paddingBottom: space.x1 },
});
