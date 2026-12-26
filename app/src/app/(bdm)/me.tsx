import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { CloudOff, LogOut, Send, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { dismiss, flush, useOutbox } from '@/lib/api';
import { clock, plural } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Choices, More, Notice, Primary, Row, Secondary, Section, Sheet, T, TabScreen, TextButton } from '@/ui/kit';
import { space } from '@/ui/theme';

export default function Me() {
  const { session, signOut, base, demo, shopGps, setShopGps } = useSession(), { waiting, failed } = useOutbox(), me = session!.bdm!;
  const [camera, askCamera] = useCameraPermissions(), [place, askPlace] = Location.useForegroundPermissions(), [leaving, setLeaving] = useState(false);
  const permission = (p: any, ask: () => void) => (p?.granted ? undefined : () => (p?.canAskAgain === false ? Linking.openSettings() : ask()));
  return (
    <TabScreen title={me.name} note={`${me.code}, ${me.territory}`}>
      {waiting.length > 0 && <Notice icon={CloudOff} tone="warning" title={`${plural(waiting.length, 'update')} waiting to send`} text="They send by themselves when you have signal. Do not sign out before then." action={{ label: 'Send now', icon: Send, onPress: flush }} />}
      {failed.map((w) => <Notice key={w.key} icon={TriangleAlert} tone="danger" title={`${w.label} was not accepted`} text={`${w.error}. Saved ${clock(w.at)}.`} action={{ label: 'Clear this message', onPress: () => dismiss(w.key) }} />)}
      <Row title="Location" sub={place?.granted ? 'Allowed while you use the app' : 'Off. Tap to allow, so visits can be proven.'} onPress={permission(place, askPlace)} />
      <Row title="Camera" sub={camera?.granted ? 'Allowed, for sticker scans' : 'Off. Tap to allow, for sticker scans.'} onPress={permission(camera, askCamera)} />
      {demo && <Section title="Sample data" right="demo only">
        <T style={{ marginBottom: space.x1 }}>The outlets are made up, so your real location is far from them.</T>
        <Choices label="Location to use at check-in" value={shopGps ? 'shop' : 'real'} options={[{ value: 'real', label: 'My real location' }, { value: 'shop', label: 'Pretend I’m there' }]} onChange={(v) => setShopGps(v === 'shop')} />
        {shopGps && <T v="small">These visits are marked as a fake location, as a real one would be.</T>}
      </Section>}
      <View style={{ marginTop: space.x3 }}><More label="Server address"><T>{base}</T><T v="small">Sign out to change it.</T></More></View>
      <View style={{ height: space.x3 }} />
      <Secondary label="Sign out" icon={LogOut} onPress={() => (waiting.length ? setLeaving(true) : signOut())} />
      <Sheet open={leaving} title="Sign out with unsent updates?" onClose={() => setLeaving(false)}>
        <T style={{ marginBottom: space.x2 }}>{plural(waiting.length, 'update')} will stay on this phone and send only after {me.name} signs in here again.</T>
        <Primary label="Stay signed in" onPress={() => setLeaving(false)} /><TextButton label="Sign out anyway" tone="danger" onPress={signOut} />
      </Sheet>
    </TabScreen>
  );
}
