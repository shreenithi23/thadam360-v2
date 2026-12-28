import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react-native';
import { View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { QR } from '@/lib/format';
import { Icon, T, Tick } from './kit';
import { color, space, tones } from './theme';

const gpsWords = (e: any): [string, string, boolean] => {
  const at = e.gps_distance_m === null ? '' : e.gps_distance_m < 1000 ? `${e.gps_distance_m} m away` : `${(e.gps_distance_m / 1000).toFixed(1)} km away`, acc = `Accurate to ${Math.round(e.gps_accuracy_m ?? 0)} m`;
  if (e.gps_is_mock) return ['Fake location', 'The phone said it was not real', false];
  return e.gps_result === 'match' ? [at, acc, true] : e.gps_result === 'weak' ? [at, `Weak signal. ${acc}`, true] : e.gps_result === 'far' ? [at, `Too far. ${acc}`, false]
    : e.gps_result === 'no_gps' ? ['No location', 'Not allowed or not found', false] : ['Can’t compare', 'The shop has no saved location', false];
};
export function Verdict({ e }: { e: any }) {
  const [title, text] = e.label === 'corroborated' ? ['Proven', 'The sticker and the location agree.']
    : e.label === 'partial' ? ['Partly proven', e.qr_result === 'match' ? (e.gps_is_mock ? 'The sticker matches, but the phone gave a fake location.' : 'The sticker matches, but the location does not back it up.') : e.shares_location_with > 0 ? 'Location agrees, but other outlets share this building.' : 'Location agrees, but the sticker was not matched.']
    : ['Self-reported', 'Neither the sticker nor the location backs this up yet.'];
  const dark = e.label === 'corroborated', tone = tones[e.label === 'partial' ? 'warning' : 'danger'];
  return (
    <View accessible style={{ flexDirection: 'row', gap: space.x2, padding: space.x2, backgroundColor: dark ? color.night : tone.bg }}>
      <Icon as={dark ? ShieldCheck : e.label === 'partial' ? ShieldAlert : ShieldQuestion} size={24} c={dark ? color.brandInverse : tone.fg} />
      <View style={{ flex: 1 }}><T v="titleM" c={dark ? color.white : tone.fg}>{title}</T><T v="small" c={dark ? color.nightMuted : color.ink}>{text}</T></View>
    </View>
  );
}
export function Checks({ e }: { e: any }) {
  const [place, detail, ok] = gpsWords(e);
  const cell = (label: string, value: string, sub: string, good: boolean, second?: boolean) => (
    <View accessible style={{ flex: 1, paddingVertical: space.x2, paddingLeft: second ? space.x2 : 0, borderLeftWidth: second ? 1 : 0, borderLeftColor: color.rule }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingRight: space.x1 }}><T v="mono" c={color.slate}>{label}</T><Tick ok={good} /></View>
      <T v="heading">{value}</T><T v="small" c={color.slate}>{sub}</T>
    </View>);
  return (
    <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: color.rule }}>
      {cell('QR sticker', QR[e.qr_result], e.qr_result === 'match' ? 'This counter’s sticker' : e.qr_result === 'mismatch' ? 'Saved for the sticker’s outlet' : 'Not proven by sticker', e.qr_result === 'match')}
      {cell('GPS', place, detail, ok, true)}
    </View>
  );
}
/** Distance only. The phone does not know the direction, so this is a dial and not a map. */
export function Dial({ metres }: { metres: number | null }) {
  const far = metres === null ? 0 : Math.min(1.35, metres / 75), x = 164 + 72 * far;
  return (
    <View accessible accessibilityLabel={metres === null ? 'No distance' : `${metres} metres from the shop, inside a 75 metre match zone`} style={{ backgroundColor: color.subtle, alignItems: 'center' }}>
      <Svg width={328} height={168}>
        {[24, 48].map((r) => <Circle key={r} cx={164} cy={84} r={r} fill="none" stroke={color.control} strokeWidth={1} />)}
        <Circle cx={164} cy={84} r={72} fill={color.brandSoft} fillOpacity={0.7} stroke={color.brand} strokeWidth={1.5} strokeDasharray="5 5" />
        <Rect x={154} y={74} width={20} height={20} fill={color.night} />
        {metres !== null && <><Line x1={164} y1={84} x2={x} y2={84} stroke={color.brand} strokeWidth={1.5} /><Circle cx={x} cy={84} r={8} fill={color.brand} stroke={color.white} strokeWidth={3} /></>}
      </Svg>
      <T v="mono" c={color.slate} style={{ marginBottom: space.x1, textAlign: 'center' }}>Shop in the middle. Ring is the 75 m match zone.</T>
    </View>
  );
}
