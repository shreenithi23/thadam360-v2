import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Flashlight, FlashlightOff, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, message, useApi } from '@/lib/api';
import { checkIn, newVisitId, whereAmI } from '@/lib/checkin';
import { useSession } from '@/lib/session';
import { IconButton, Primary, Secondary, T, TextButton } from '@/ui/kit';
import { color, MARGIN, space } from '@/ui/theme';

export default function Scan() {
  const { outlet: outletId, stop } = useLocalSearchParams<{ outlet: string; stop?: string }>(), router = useRouter(), inset = useSafeAreaInsets(), { demo, shopGps } = useSession();
  const { data } = useApi(`/outlets/${outletId}/brief`), outlet = data?.outlet;
  const [allowed, ask] = useCameraPermissions(), [torch, setTorch] = useState(false), [step, setStep] = useState<string | null>(null), [problem, setProblem] = useState<{ text: string; visit?: string } | null>(null);
  const visitId = useRef(newVisitId()), working = useRef(false);

  async function go(qr?: string) {
    if (working.current || !outlet) return;
    working.current = true; setProblem(null);
    try {
      setStep('Finding your location');
      const gps = await whereAmI(shopGps && demo ? outlet : null);
      setStep('Checking you in');
      const id = await checkIn({ outlet, stopId: stop, qr, gps, visitId: visitId.current });
      router.replace(`/visit/${id}/checked-in` as any);
    } catch (e) {
      setStep(null);
      setProblem({ text: message(e), visit: e instanceof ApiError ? e.details?.open_visit_id : undefined });
      // Leave the message up until the person taps, so the camera does not retry in a loop.
    }
  }
  const scanned = (text: string) => { if (!problem) go(text); };

  return (
    <View style={{ flex: 1, backgroundColor: color.night, paddingTop: inset.top, paddingBottom: inset.bottom + space.x2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 64, paddingHorizontal: 4 }}>
        <IconButton as={X} label="Close" c={color.white} onPress={() => router.back()} />
        <T v="heading" c={color.white} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{outlet?.name ?? ''}</T>
        {allowed?.granted ? <IconButton as={torch ? FlashlightOff : Flashlight} label={torch ? 'Turn light off' : 'Turn light on'} c={color.white} onPress={() => setTorch(!torch)} /> : <View style={{ width: 48 }} />}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: MARGIN }}>
        <View style={s.frame}>
          {allowed?.granted && !step && !problem && <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => scanned(r.data)} />}
          {step && <ActivityIndicator size="large" color={color.white} />}
          {(['tl', 'tr', 'bl', 'br'] as const).map((c) => <View key={c} pointerEvents="none" style={[s.corner, s[c]]} />)}
        </View>
        <T v="titleM" c={color.white} accessibilityLiveRegion="polite" style={{ textAlign: 'center', marginTop: space.x3 }}>{step ?? (problem ? 'Not checked in' : 'Scan the counter sticker')}</T>
        <T c={color.nightMuted} accessibilityLiveRegion="assertive" style={{ textAlign: 'center' }}>{problem?.text ?? (step ? 'Keep the app open.' : 'It proves you are at this shop and not the one next door.')}</T>
      </View>
      <View style={{ paddingHorizontal: MARGIN, gap: space.x1 }}>
        {problem?.visit ? <Primary label="Go to the open visit" onPress={() => router.replace(`/visit/${problem.visit}/work` as any)} />
          : problem ? <Primary label="Scan again" onPress={() => { working.current = false; setProblem(null); }} />
          : allowed && !allowed.granted && !step ? <Primary label="Allow the camera" onPress={ask} /> : null}
        {!step && demo && !problem && <TextButton tone="inverse" label="Use the sample sticker" disabled={!outlet} onPress={() => go(`demo-sticker-${outlet.code}`)} />}
        {!step && !problem?.visit && <Secondary inverse label="Sticker missing? Check in with GPS" disabled={!outlet} onPress={() => { working.current = false; go(); }} />}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  frame: { width: 256, height: 256, backgroundColor: color.nightRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  corner: { position: 'absolute', width: 32, height: 32, borderColor: color.white },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3 }, tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3 }, br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3 },
});
