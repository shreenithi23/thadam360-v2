import QRCode from 'qrcode/lib/core/qrcode';
import { QrCode } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { message, send, useApi } from '@/lib/api';
import { Field, Loading, Notice, Primary, Row, Screen, Sheet, T, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

function Code({ text }: { text: string }) {
  const { d, n } = useMemo(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, parts: string[] = [];
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) parts.push(`M${x} ${y}h1v1h-1z`);
    return { d: parts.join(''), n: m.size };
  }, [text]);
  return <Svg accessibilityLabel="New sticker code" width={240} height={240} viewBox={`-4 -4 ${n + 8} ${n + 8}`}><Rect x={-4} y={-4} width={n + 8} height={n + 8} fill={color.white} /><Path d={d} fill="#000" /></Svg>;
}
export default function Sticker() {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [pick, setPick] = useState<any>(null), [made, setMade] = useState<any>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const { data } = useApi(`/outlets?limit=20${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  async function issue() { setBusy(true); setError(null); try { setMade({ ...(await send('POST', `/admin/outlets/${pick.id}/qr`)), outlet: pick }); setPick(null); } catch (e) { setError(message(e)); } setBusy(false); }
  if (made) return (
    <Screen eyebrow={`Code ${made.outlet.code}`} title={made.outlet.name}>
      <View style={{ alignItems: 'center', gap: space.x2, paddingVertical: space.x2 }}><Code text={made.qr_payload} /><T v="heading">{made.outlet.name}</T><T v="mono">Thadam360 {made.outlet.code}</T></View>
      <Notice icon={QrCode} title="Take a screenshot and print it now" text="This code is shown once. The old sticker has stopped working." />
      <TextButton label="Reissue another" onPress={() => setMade(null)} />
    </Screen>);
  return (
    <Screen title="Reissue a sticker">
      <Field label="Outlet" value={text} onChangeText={setText} placeholder="Name or outlet code" />
      {data ? data.items.map((o: any) => <Row key={o.id} title={o.name} sub={`${o.town}, code ${o.code}`} onPress={() => { setPick(o); setError(null); }} />) : <Loading />}
      <Sheet open={!!pick} title={`Replace the sticker at ${pick?.name}?`} onClose={() => setPick(null)}>
        <T style={{ marginBottom: space.x2 }}>The sticker on the counter stops working at once. BDMs can check in there by location until the new one is up.</T>
        {error && <T c={color.red}>{error}</T>}<Primary label="Make a new sticker" onPress={issue} busy={busy} />
      </Sheet>
    </Screen>
  );
}
