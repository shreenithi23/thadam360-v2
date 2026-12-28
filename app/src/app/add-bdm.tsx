import { useRouter } from 'expo-router';
import { CheckCircle2, UserPlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { message, send, useApi } from '@/lib/api';
import { Choices, Field, Notice, Primary, Row, Screen, Secondary, Section, T } from '@/ui/kit';
import { color, space } from '@/ui/theme';

export default function AddBdm() {
  const router = useRouter();
  const list = useApi('/admin/bdms');
  const outletList = useApi('/outlets?limit=100');
  const bdms: any[] = list.data?.items ?? [];
  const outlets: any[] = outletList.data?.items ?? [];

  const territories = useMemo(() => {
    const set = new Set<string>();
    bdms.forEach((b) => b?.territory && set.add(String(b.territory)));
    outlets.forEach((o) => o?.territory && set.add(String(o.territory)));
    return Array.from(set).sort().map((t) => ({ value: t, label: t }));
  }, [bdms, outlets]);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [territory, setTerritory] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<any>(null);
  const [share, setShare] = useState<any[]>([]);
  const sameCity = bdms.filter((b) => b.active && String(b.territory).toLowerCase() === territory.trim().toLowerCase());

  const ready = code.trim().length >= 2 && name.trim().length >= 2 && territory.trim().length >= 2 && /^\d{4,6}$/.test(pin);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await send('POST', '/admin/bdms', {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        territory: territory.trim(),
        pin,
      });
      setCreated(res.bdm);
      setShare(res.share ?? []);
      setCode('');
      setName('');
      setPin('');
      list.reload();
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }

  return (
    <Screen eyebrow="Manager admin" title="Add a BDM">
      {created && (
        <Notice
          icon={CheckCircle2}
          tone="positive"
          title={`${created.name} added`}
          text={`Sign-in code: ${created.code} · Territory: ${created.territory}. Share the PIN you set securely.${share.length > 1 ? ` ${created.territory}’s shops are now split by area: ${share.map((x) => `${x.name} ${x.outlets}`).join(', ')}. Plans already made for today stay as they are.` : ''}`}
        />
      )}

      <Section first title="BDM details">
        <Field label="BDM code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. BDM04" maxLength={20} />
        <Field label="Full name" value={name} onChangeText={setName} placeholder="e.g. Karthik S" maxLength={120} />
        {territories.length > 0 && (
          <Choices label="Quick-pick territory" value={territories.some((t) => t.value === territory) ? territory : null} options={territories} onChange={setTerritory} />
        )}
        <Field label="Territory" value={territory} onChangeText={setTerritory} placeholder="e.g. Madurai" maxLength={80} />
        {sameCity.length > 0 && (
          <T v="small" c={color.slate}>{`${sameCity.map((b) => b.name).join(' and ')} already ${sameCity.length === 1 ? 'covers' : 'cover'} ${sameCity[0].territory}. The shops there will be split by area, about the same number each.`}</T>
        )}
        <Field label="Sign-in PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} secureTextEntry keyboardType="number-pad" placeholder="4 to 6 digits" maxLength={6} error={error} />
        <Primary label="Add BDM" icon={UserPlus} onPress={save} disabled={!ready} busy={busy} />
      </Section>

      {bdms.length > 0 && (
        <Section title="Current team" right={`${bdms.length} BDMs`}>
          {bdms.map((b, i) => (
            <Row key={b.id} last={i === bdms.length - 1} title={b.name} sub={`${b.code} · ${b.territory}${b.outlets == null ? '' : ` · ${b.outlets} open shops`}`} />
          ))}
        </Section>
      )}

      <View style={{ marginTop: space.x1 }}>
        <Secondary label="Done" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
