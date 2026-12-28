import * as Location from 'expo-location';
import QRCode from 'qrcode/lib/core/qrcode';
import { LocateFixed, QrCode, Store } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { message, send, useApi } from '@/lib/api';
import { Choices, Field, Notice, Primary, Screen, Secondary, Section, T } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const TYPES = [
  { value: 'multi_brand', label: 'Multi-brand' },
  { value: 'single_brand', label: 'Single-brand' },
  { value: 'large_format', label: 'Large format' },
];

function Code({ text }: { text: string }) {
  const { d, n } = useMemo(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, parts: string[] = [];
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) parts.push(`M${x} ${y}h1v1h-1z`);
    return { d: parts.join(''), n: m.size };
  }, [text]);
  return (
    <Svg accessibilityLabel="New shop sticker code" width={220} height={220} viewBox={`-4 -4 ${n + 8} ${n + 8}`}>
      <Rect x={-4} y={-4} width={n + 8} height={n + 8} fill={color.white} />
      <Path d={d} fill="#000" />
    </Svg>
  );
}

export default function AddOutlet() {
  const bdmList = useApi('/admin/bdms');
  const outletList = useApi('/outlets?limit=100');
  const bdms: any[] = bdmList.data?.items ?? [];
  const outlets: any[] = outletList.data?.items ?? [];

  // Pull territories from both BDMs and existing outlets so any newly created custom territory appears in quick-pick.
  const territories = useMemo(() => {
    const set = new Set<string>();
    bdms.forEach((b) => b?.territory && set.add(String(b.territory)));
    outlets.forEach((o) => o?.territory && set.add(String(o.territory)));
    return Array.from(set).sort().map((t) => ({ value: t, label: t }));
  }, [bdms, outlets]);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('multi_brand');
  const [town, setTown] = useState('');
  const [territory, setTerritory] = useState('');
  const [assignedId, setAssignedId] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<any>(null);

  const bdmChoices = useMemo(() => {
    const key = territory.trim().toLowerCase();
    return [
      { value: '', label: 'Nearest BDM' },
      ...bdms.filter((b) => String(b.territory).trim().toLowerCase() === key).map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })),
    ];
  }, [bdms, territory]);

  const ready = code.trim().length >= 2 && name.trim().length >= 2 && town.trim().length >= 2 && territory.trim().length >= 2;

  function applyTerritory(val: string) {
    setTerritory(val);
    const key = val.trim().toLowerCase();
    // With two or more BDMs in the city, the server gives the shop to whoever has the nearest one.
    const team = bdms.filter((b) => String(b.territory).trim().toLowerCase() === key);
    setAssignedId(team.length === 1 ? team[0].id : '');
  }

  async function useCurrentLocation() {
    setLocating(true);
    setLocError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocError('Location permission denied. Allow it in your browser or phone settings.');
        setLocating(false);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLat(pos.coords.latitude.toFixed(6));
      setLng(pos.coords.longitude.toFixed(6));
    } catch (e) {
      setLocError(message(e) || 'Could not get your current location.');
    }
    setLocating(false);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await send('POST', '/admin/outlets', {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        type,
        town: town.trim(),
        territory: territory.trim(),
        ...(assignedId ? { assigned_bdm_id: assignedId } : {}),
        ...(lat.trim() && lng.trim() ? { lat: Number(lat), lng: Number(lng) } : {}),
      });
      setMade(res);
      outletList.reload();
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }

  function reset() {
    setMade(null);
    setCode('');
    setName('');
    setTown('');
    setLat('');
    setLng('');
    setLocError(null);
    setError(null);
  }

  if (made) {
    return (
      <Screen eyebrow={`Code ${made.outlet.code}`} title={made.outlet.name}>
        <Section first title="Shop added with QR sticker">
          <View style={{ alignItems: 'center', gap: space.x2, paddingVertical: space.x1 }}>
            <Code text={made.qr_payload} />
            <T v="heading">{made.outlet.name}</T>
            <T v="mono" c={color.slate}>தடம்360 {made.outlet.code} · {made.outlet.territory}</T>
          </View>
          <Notice icon={QrCode} title="Take a screenshot and print it now" text="This sticker code is shown once. Stick it at the shop counter for QR check-ins." />
        </Section>
        <View style={{ gap: space.x1 }}>
          <Secondary label="Add another shop" onPress={reset} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen eyebrow="Manager admin" title="Add a shop">
      <Section first title="Shop details">
        <Field label="Outlet code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. OUT040" maxLength={30} />
        <Field label="Shop name" value={name} onChangeText={setName} placeholder="e.g. Annai Cell World" maxLength={140} />
        <Choices label="Shop type" value={type} options={TYPES} onChange={setType} />
        {territories.length > 0 && (
          <Choices label="Quick-pick territory" value={territories.some((t) => t.value === territory) ? territory : null} options={territories} onChange={applyTerritory} />
        )}
        <Field label="Territory" value={territory} onChangeText={applyTerritory} placeholder="e.g. Madurai" maxLength={80} />
        <Field label="Town / locality" value={town} onChangeText={setTown} placeholder="e.g. Anna Nagar, Simmakkal" maxLength={80} hint="Specific area or town inside the territory." />
        {bdms.length > 0 && (
          <Choices label="Assigned BDM" value={assignedId} options={bdmChoices} onChange={setAssignedId} />
        )}
      </Section>

      <Section title="GPS coordinates (optional)">
        <T v="small" c={color.slate} style={{ marginBottom: space.x1 }}>Leave empty if unknown — it can still be checked in via QR sticker.</T>
        <View style={{ marginBottom: space.x2 }}>
          <Secondary
            label={locating ? 'Getting current location…' : 'Use current location'}
            icon={LocateFixed}
            disabled={locating}
            onPress={useCurrentLocation}
          />
          {locError && <T v="small" c={color.red} style={{ marginTop: 6 }}>{locError}</T>}
        </View>
        <Field label="Latitude" value={lat} onChangeText={setLat} keyboardType="decimal-pad" placeholder="e.g. 9.9252" />
        <Field label="Longitude" value={lng} onChangeText={setLng} keyboardType="decimal-pad" placeholder="e.g. 78.1198" error={error} />
        <Primary label="Add shop & generate QR" icon={Store} onPress={save} disabled={!ready} busy={busy} />
      </Section>
    </Screen>
  );
}
