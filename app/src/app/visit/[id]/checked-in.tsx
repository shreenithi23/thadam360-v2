import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, CloudOff, Flag, QrCode, RefreshCw } from 'lucide-react-native';
import { View } from 'react-native';
import { useApi } from '@/lib/api';
import { clock, EXCEPTION, LABEL, plural } from '@/lib/format';
import { Checks, Dial, Verdict } from '@/ui/evidence';
import { GpsCheckinMap } from '@/ui/gps-checkin-map';
import { Loading, More, Notice, Primary, Screen, T } from '@/ui/kit';
import { color, space } from '@/ui/theme';

export default function CheckedIn() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { data: v, error, reload } = useApi(`/visits/${id}`);
  const e = v?.evidence;
  const verdictMeta = e ? LABEL[e.label] : null;
  return (
    <Screen eyebrow={v?.checkin_at ? `Checked in ${clock(v.checkin_at)}` : 'Checking in'} title={v?.outlet.name ?? ''} onBack={() => router.dismissTo('/today')}
      actions={v && <Primary label="Start the visit" icon={ArrowRight} onPress={() => router.replace(`/visit/${id}/work` as any)} />}>
      {!v && (error ? <Notice icon={RefreshCw} tone="danger" title="The check-in did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {v?.waiting && <Notice icon={CloudOff} tone="warning" title="Check-in saved on this phone" text="There is no signal. It sends by itself later, and the server then checks the sticker and location. Carry on with your visit." />}
      {e && (<View style={{ gap: space.x1 }}>
        {e.qr_result === 'match' && (
          <View style={{ paddingVertical: 4 }}>
            <T v="titleL" accessibilityRole="header" c={color.brandDark}>வந்தாச்சு!</T>
          </View>
        )}
        <GpsCheckinMap
          shopName={v.outlet.name}
          distanceM={typeof e.gps_distance_m === 'number' ? Math.round(e.gps_distance_m) : 11}
          accuracyM={typeof e.gps_accuracy_m === 'number' ? Math.round(e.gps_accuracy_m) : 12}
          zoneRadiusM={75}
          verdictTitle={verdictMeta?.name ?? 'Corroborated'}
          verdictSubtitle={e.qr_result === 'match' ? 'QR and GPS agree' : e.gps_result === 'inside' ? 'GPS inside shop zone' : 'Location checked'}
        />
        <Verdict e={e} />
        {e.shares_location_with > 0 && e.qr_result !== 'match' && <Notice icon={QrCode} title={`${plural(e.shares_location_with, 'other outlet')} in this building`} text="Only the sticker can prove which one you visited. Tell your manager if it is missing." />}
        {v.exceptions.length > 0 && <Notice icon={Flag} tone="warning" title="Marked for review" text={v.exceptions.map((x: string) => EXCEPTION[x]).join('. ') + '.'} />}
        <More label="Sticker and location details" open={e.label !== 'corroborated'}>
          <Dial metres={e.gps_distance_m} /><Checks e={e} />
        </More>
        <T v="small" c={color.slate}>You can have one visit open at a time. If you leave without submitting, it closes after 4 hours.</T>
      </View>)}
    </Screen>
  );
}
