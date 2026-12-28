import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { Camera, CheckCircle2, CloudOff, LogOut, MapPin, Mic, Send, TriangleAlert, Wifi } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dismiss, flush, useApi, useOutbox } from '@/lib/api';
import { VISITS } from '@/lib/checkin';
import { clock, dayMonth, istDate, plural } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { Bar, Choices, Icon, More, Notice, Primary, Row, Secondary, Section, Sheet, T, TabScreen, Tag, TextButton } from '@/ui/kit';
import { Night, Stats } from '@/ui/night';
import { color, glassIcon, MARGIN, radius, space } from '@/ui/theme';
import { useTheme } from '@/ui/theme-context';
import { ThemeSection } from '@/ui/theme-toggle';

type Lang = 'mixed' | 'ta' | 'en';
const LANG_KEY = 'voice_note_language';
const LANGS: { value: Lang; label: string }[] = [
  { value: 'mixed', label: 'Mixed' },
  { value: 'ta', label: 'Tamil' },
  { value: 'en', label: 'English' },
];

function initials(name: string) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase() || 'B';
}

export default function Me() {
  useTheme();
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { session, signOut, base, demo, shopGps, setShopGps } = useSession();
  const { waiting, failed } = useOutbox();
  const { plan } = usePlan();
  const visits = useApi(VISITS);
  const promises = useApi('/commitments?status=open,in_progress&limit=100');
  const me = session!.bdm!;

  const [camera, askCamera] = useCameraPermissions();
  const [place, askPlace] = Location.useForegroundPermissions();
  const [micGranted, setMicGranted] = useState<boolean | null>(null);
  const [lang, setLang] = useState<Lang>('mixed');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    getRecordingPermissionsAsync().then((p) => setMicGranted(!!p?.granted)).catch(() => setMicGranted(false));
    AsyncStorage.getItem(LANG_KEY).then((v) => { if (v === 'ta' || v === 'en' || v === 'mixed') setLang(v); });
  }, []);

  const chooseLang = (v: Lang) => { setLang(v); AsyncStorage.setItem(LANG_KEY, v).catch(() => {}); };
  const permission = (p: any, ask: () => void) => (p?.granted ? undefined : () => (p?.canAskAgain === false ? Linking.openSettings() : ask()));
  const askMic = async () => {
    try { const p = await requestRecordingPermissionsAsync(); setMicGranted(!!p?.granted); } catch { setMicGranted(false); }
  };

  const stops: any[] = (plan?.stops ?? []).filter((s: any) => s.state !== 'unavailable');
  const visitedCount = stops.filter((s) => s.state === 'visited').length;
  const pct = stops.length ? Math.round((visitedCount / stops.length) * 100) : 0;

  const myVisits: any[] = (visits.data?.items ?? []).filter((v: any) => v.bdm?.id === me.id && v.status === 'submitted');
  const provenCount = myVisits.filter((v) => v.evidence?.label === 'corroborated').length;
  const trustPct = myVisits.length ? Math.round((provenCount / myVisits.length) * 100) : null;
  const openPromises = promises.data?.items?.length ?? null;

  const perms = [
    { icon: MapPin, label: 'Location', sub: place?.granted ? 'Allowed while using the app' : 'Needed to verify check-ins', ok: !!place?.granted, onPress: permission(place, askPlace) },
    { icon: Camera, label: 'Camera', sub: camera?.granted ? 'Allowed for sticker scans' : 'Needed to scan shop QR stickers', ok: !!camera?.granted, onPress: permission(camera, askCamera) },
    { icon: Mic, label: 'Microphone', sub: micGranted ? 'Allowed for voice visit notes' : 'Needed to record voice notes', ok: !!micGranted, onPress: micGranted ? undefined : askMic },
  ];

  return (
    <TabScreen
      refreshing={visits.loading && !!visits.data}
      onRefresh={() => { visits.reload(); promises.reload(); }}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <View style={s.avatar}>
              <T v="heading" c={color.brandInverse}>{initials(me.name)}</T>
            </View>
            <View style={{ flex: 1 }}>
              <T v="titleL" c={color.white} accessibilityRole="header">{me.name}</T>
              <T v="small" c={color.nightMuted}>{me.code} · {me.territory}</T>
            </View>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>ACTIVE</T>
            </View>
          </View>
          <Stats
            items={[
              { value: plan ? `${visitedCount}/${stops.length}` : '–', label: 'stops today' },
              { value: trustPct !== null ? `${trustPct}%` : '–', label: 'trusted' },
              { value: openPromises !== null ? String(openPromises) : '–', label: 'open promises' },
            ]}
          />
        </Night>
      }
    >
      {waiting.length > 0 && (
        <Notice
          icon={CloudOff}
          tone="warning"
          title={`${plural(waiting.length, 'update')} waiting to send`}
          text="They send by themselves when you have signal. Do not sign out before then."
          action={{ label: 'Send now', icon: Send, onPress: flush }}
        />
      )}
      {failed.map((w) => (
        <Notice
          key={w.key}
          icon={TriangleAlert}
          tone="danger"
          title={`${w.label} was not accepted`}
          text={`${w.error}. Saved ${clock(w.at)}.`}
          action={{ label: 'Clear this message', onPress: () => dismiss(w.key) }}
        />
      ))}

      {/* Sync & Today's Activity */}
      <Section title="Today’s progress" right={plan ? `${pct}% done` : undefined}>
        <Bar part={visitedCount} of={Math.max(stops.length, 1)} c={color.brand} />
        <View style={s.statusRow}>
          <View style={s.syncBadge}>
            <View style={[s.permIcon, { backgroundColor: waiting.length ? color.amberSoft : color.greenSoft }]}>
              <Icon as={waiting.length ? CloudOff : Wifi} size={15} c={waiting.length ? color.amber : color.green} />
            </View>
            <T v="smallStrong">{waiting.length ? `${waiting.length} queued offline` : 'All synced'}</T>
          </View>
          <T v="mono" c={color.slate}>{((plan?.route_m ?? 0) / 1000).toFixed(1)} km route</T>
        </View>
        {myVisits.length > 0 && (
          <View style={{ marginTop: space.x1 }}>
            <More label={`Recent visits (${Math.min(myVisits.length, 3)})`}>
              {myVisits.slice(0, 3).map((v, i, arr) => (
                <Row
                  key={v.id}
                  last={i === arr.length - 1}
                  title={v.outlet?.name ?? 'Visit'}
                  sub={v.checkin_at ? `${dayMonth(istDate(v.checkin_at))} · ${clock(v.checkin_at)}` : 'Submitted'}
                  left={<Icon as={CheckCircle2} size={18} c={color.green} />}
                  onPress={() => router.push(`/visit/${v.id}` as any)}
                />
              ))}
            </More>
          </View>
        )}
      </Section>

      {/* Device Permissions */}
      <Section title="Device permissions">
        {perms.map((p, i) => (
          <Pressable
            key={p.label}
            accessibilityRole={p.onPress ? 'button' : undefined}
            disabled={!p.onPress}
            onPress={p.onPress}
            style={({ pressed }) => [s.permRow, { borderBottomColor: color.rule }, i === perms.length - 1 && { borderBottomWidth: 0 }, pressed && { opacity: 0.72 }]}
          >
            <View style={[s.permIcon, { backgroundColor: p.ok ? color.greenSoft : color.amberSoft }]}>
              <Icon as={p.icon} size={16} c={p.ok ? color.green : color.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{p.label}</T>
              <T v="small" c={color.slate}>{p.sub}</T>
            </View>
            <Tag label={p.ok ? 'ON' : 'OFF'} tone={p.ok ? 'positive' : 'warning'} />
          </Pressable>
        ))}
      </Section>

      {/* Appearance */}
      <ThemeSection />

      {/* Voice Note Language */}
      <Section title="Voice note language" right="saved on phone">
        <Choices value={lang} options={LANGS} onChange={chooseLang} />
        <T v="small" c={color.slate} style={{ marginTop: -8 }}>Used when transcribing your recorded visit notes.</T>
      </Section>

      {demo && (
        <Section title="Sample data" right="demo only">
          <T style={{ marginBottom: space.x1 }}>The shops are in Tamil Nadu, so your real location is probably far from them.</T>
          <Choices
            label="Location to use at check-in"
            value={shopGps ? 'shop' : 'real'}
            options={[{ value: 'real', label: 'My real location' }, { value: 'shop', label: 'Pretend I’m there' }]}
            onChange={(v) => setShopGps(v === 'shop')}
          />
          {shopGps && <T v="small" c={color.slate}>The app sends the shop’s location and does not ask your browser. It is marked as fake, so these visits are never "Proven".</T>}
        </Section>
      )}

      <More label="Server address">
        <T v="smallStrong">{base}</T>
        <T v="small" c={color.slate} style={{ marginTop: 4 }}>Sign out to change it.</T>
      </More>

      <View style={s.footer}>
        <Secondary label="Sign out" icon={LogOut} onPress={() => (waiting.length ? setLeaving(true) : signOut())} />
        <T v="mono" c={color.slate} style={{ textAlign: 'center', marginTop: space.x1 }}>தடம்360 · v2.0.0</T>
      </View>

      <Sheet open={leaving} title="Sign out with unsent updates?" onClose={() => setLeaving(false)}>
        <T style={{ marginBottom: space.x2 }}>{plural(waiting.length, 'update')} will stay on this phone and send only after {me.name} signs in here again.</T>
        <Primary label="Stay signed in" onPress={() => setLeaving(false)} />
        <TextButton label="Sign out anyway" tone="danger" onPress={signOut} />
      </Sheet>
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  syncBadge: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassIcon(),
  },
  footer: { marginTop: space.x1, paddingBottom: space.x1 },
});
