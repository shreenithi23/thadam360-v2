import { CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { message, send, useApi } from '@/lib/api';
import { dayMonth, FACTOR } from '@/lib/format';
import { Empty, Field, Loading, More, Notice, Primary, Row, Screen, Section, Sheet, T } from '@/ui/kit';
import { color } from '@/ui/theme';

const GROUPS = [
  { key: 'scoring_weights', title: 'Score weights', note: 'Must add up to 100', names: FACTOR },
  { key: 'plan_settings', title: 'Daily plan', names: { stops_target: 'Stops to aim for', stops_max: 'Most stops in a day', cluster_radius_km: 'Group radius in km', min_score: 'Lowest score to add' } },
  { key: 'gps_thresholds', title: 'GPS limits', names: { match_m: 'Match zone in metres', good_accuracy_m: 'Good accuracy in metres', checkout_far_m: 'Check-out limit in metres' } },
] as { key: string; title: string; note?: string; names: Record<string, string> }[];

export default function Settings() {
  const { data, error: loadError, reload } = useApi('/admin/config'), [edit, setEdit] = useState<(typeof GROUPS)[number] | null>(null), [values, setValues] = useState<Record<string, string>>({}), [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
  const total = Object.values(values).reduce((s, v) => s + Number(v), 0), numbers = Object.values(values).every((v) => v.trim() !== '' && Number(v) >= 0), weights = edit?.key === 'scoring_weights';
  async function save() {
    setBusy(true); setError(null);
    try { await send('PUT', `/admin/config/${edit!.key}`, { value: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])), reason }); setEdit(null); setSaved(true); reload(); } catch (e) { setError(message(e)); }
    setBusy(false);
  }
  return (
    <Screen title="Planning rules">
      {saved && <Notice icon={CircleCheck} tone="positive" title="Saved" text="New plans use this. Plans already made stay the same." />}
      {!data ? (loadError ? <Empty text={loadError} /> : <Loading />) : (<>
        {GROUPS.map((g, i) => (
          <Section key={g.key} first={i === 0} title={g.title} right={g.note}>
            <Row title="Change these" onPress={() => { setEdit(g); setReason(''); setError(null); setValues(Object.fromEntries(Object.keys(data[g.key]).map((k) => [k, String(data[g.key][k])]))); }} last />
            <More label="Current values">{Object.entries(g.names).map(([k, n]) => <Row key={k} title={n} right={String(data[g.key][k])} />)}</More>
          </Section>))}
        <Section title="Billing data up to" right={dayMonth(data.as_of_date)}>{null}</Section>
      </>)}
      <Sheet open={!!edit} title={edit?.title ?? ''} onClose={() => setEdit(null)}>
        {edit && Object.entries(edit.names).map(([k, n]) => <Field key={k} label={n} value={values[k]} keyboardType="numeric" onChangeText={(v) => setValues({ ...values, [k]: v.replace(/[^\d.]/g, '') })} />)}
        {weights && <T v="bodyStrong" c={total === 100 ? color.green : color.red} style={{ marginBottom: 16 }}>Total {total} of 100</T>}
        <Field label="Why the change?" value={reason} onChangeText={setReason} maxLength={200} error={error} hint="Kept in the audit log." />
        <Primary label="Save" busy={busy} disabled={!numbers || reason.trim().length < 3 || (weights && total !== 100)} onPress={save} />
      </Sheet>
    </Screen>
  );
}
