import { useLocalSearchParams, useRouter } from 'expo-router';
import { Flag, Pencil, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { message, send, useApi } from '@/lib/api';
import { ACK, CATEGORY, clock, dayMonth, dueText, EXCEPTION, istDate, KIND, longDay, minutes, today } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Calendar } from '@/ui/calendar';
import { Checks, Verdict } from '@/ui/evidence';
import { Choices, Empty, Field, IconButton, Loading, More, Notice, Primary, Row, Screen, Section, Sheet, T, Tag, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const DONE: Record<string, string> = { done: 'Done', pending: 'Not marked', blocked: 'Blocked', not_today: 'Not today' };
const show = (v: any) => (v === null || v === '' ? 'nothing' : /^\d{4}-\d\d-\d\d$/.test(v) ? dayMonth(v) : v === 'tentative' ? 'maybe' : v);
type Fix = { type: 'note' | 'finding'; id: string; field: string; value: string | null; old: string | null; dated?: boolean };

export default function VisitRecord() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { session } = useSession(), manager = session?.role === 'manager';
  const { data: v, error, loading, reload, setData } = useApi(`/visits/${id}`), log = useApi(manager ? `/audit?entity_type=visit&entity_id=${id}` : null);
  const [fix, setFix] = useState<Fix | null>(null), [reason, setReason] = useState(''), [fixError, setFixError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (!v) return <Screen title="Visit">{error ? <Notice icon={RefreshCw} tone="danger" title="The visit did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />}</Screen>;
  const mine = v.bdm?.id === session?.bdm?.id && v.status === 'submitted', k = v.acknowledgment, time = v.checkin_at && clock(v.checkin_at);
  const steps: [string, string][] = [];
  if (v.checkin_at) steps.push([v.checkin_at, v.evidence.qr_result === 'match' ? 'Checked in by sticker' : 'Checked in']);
  if (k?.responded_at) steps.push([k.responded_at, `${ACK[k.status]}${k.responder_name ? `: ${k.responder_name}` : ''}${k.channel === 'assisted' ? ' (assisted, not independently verified)' : ' (by link)'}`]);
  if (v.checkout_at) steps.push([v.checkout_at, 'Checked out']);
  if (v.submitted_at) steps.push([v.submitted_at, 'Submitted']);
  steps.sort((a, b) => a[0].localeCompare(b[0]));

  async function save() {
    setBusy(true); setFixError(null);
    try { setData(await send('POST', `/visits/${id}/corrections`, { target_type: fix!.type, target_id: fix!.id, field: fix!.field, new_value: fix!.value, reason })); setFix(null); setReason(''); } catch (e) { setFixError(message(e)); }
    setBusy(false);
  }
  const pencil = (f: Fix, label: string) => mine && <IconButton as={Pencil} label={label} onPress={() => { setFix(f); setReason(''); setFixError(null); }} />;
  return (
    <Screen eyebrow={`${v.bdm?.name}, ${time ? `${dayMonth(istDate(v.checkin_at))}, ${time}` : ''}`} title={v.outlet.name} refreshing={loading} onRefresh={reload}>
      <Verdict e={v.evidence} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.x1, marginTop: space.x1 }}><Tag label={v.status === 'auto_closed' ? 'Closed after 4 hours' : v.status === 'submitted' ? minutes(v.duration_seconds) : 'Still open'} />{k && <Tag label={ACK[k.status]} tone={k.status === 'acknowledged' ? 'positive' : 'warning'} />}</View>
      {v.exceptions.length > 0 && <Notice icon={Flag} tone="warning" title="For review, not a finding of wrongdoing" text={v.exceptions.map((x: string) => EXCEPTION[x]).join('. ') + '.'} />}
      {k?.comment && <Notice icon={Flag} tone="warning" title="What the owner said" text={`“${k.comment}”`} />}
      <Section title="Found in the visit">
        {v.findings.filter((f: any) => f.state === 'confirmed').map((f: any) => <Row key={f.id} eyebrow={`${KIND[f.kind]}${f.category ? `, ${CATEGORY[f.category]}` : ''}${f.certainty === 'tentative' ? ', maybe' : ''}`} title={f.text} sub={f.due_date ? `By ${longDay(f.due_date)}` : undefined}
          right={pencil({ type: 'finding', id: f.id, field: 'text', value: f.text, old: f.text, dated: f.kind !== 'barrier' }, `Correct: ${f.text}`) || undefined} />)}
        {!v.findings.some((f: any) => f.state === 'confirmed') && <Empty text="No findings, only a note." />}
      </Section>
      {v.commitments.length > 0 && <Section title="Promises">{v.commitments.map((c: any) => { const d = dueText(c); return <Row key={c.id} eyebrow={d.text} eyebrowTone={d.tone} title={c.description} sub={c.responsible_name} onPress={() => router.push(`/promise/${c.id}` as any)} />; })}</Section>}
      <View style={{ borderTopWidth: 1, borderTopColor: color.ink, marginTop: space.x3 }}>
        <More label="Sticker and location"><Checks e={v.evidence} /></More>
        <More label="What happened when">{steps.map(([at, text], i) => <Row key={i} title={text} left={<T v="mono" c={color.slate}>{clock(at)}</T>} last={i === steps.length - 1} />)}</More>
        <More label="Visit note">{v.note?.text ? <View style={{ flexDirection: 'row' }}><T style={{ flex: 1 }}>{v.note.text}</T>{pencil({ type: 'note', id: v.note.id, field: 'text', value: v.note.text, old: v.note.text }, 'Correct the note')}</View> : <Empty text="No note." />}</More>
        <More label="Checklist">{v.checklist.map((i: any) => <Row key={i.id} title={i.prompt} sub={DONE[i.status] + (i.note ? `: ${i.note}` : '')} />)}{!v.checklist.length && <Empty text="The checklist was not opened." />}</More>
        {v.corrections.length > 0 && <More label={`Corrections (${v.corrections.length})`}>{v.corrections.map((c: any, i: number) => <Row key={i} title={`“${show(c.old_value)}” changed to “${show(c.new_value)}”`} sub={`${dayMonth(istDate(c.at))}, ${clock(c.at)}. ${c.reason}`} />)}</More>}
        {manager && <More label="Audit trail">{(log.data?.items ?? []).map((a: any, i: number) => <Row key={i} title={a.action === 'create' ? 'Visit created' : `${a.field}: ${a.old_value} to ${a.new_value}`} sub={`${clock(a.at)}, ${a.actor_id}`} />)}</More>}
      </View>
      <Sheet open={!!fix} title="Correct this visit" onClose={() => setFix(null)}>
        {fix && (<>
          {fix.dated && <Choices value={fix.field} options={[{ value: 'text', label: 'Words' }, { value: 'due_date', label: 'Due date' }]} onChange={(field) => { const f = v.findings.find((x: any) => x.id === fix.id); setFix({ ...fix, field, value: f[field], old: f[field] }); }} />}
          {fix.field === 'text' ? <Field label="Correct wording" value={fix.value ?? ''} onChangeText={(value) => setFix({ ...fix, value })} multiline maxLength={fix.type === 'note' ? 4000 : 300} />
            : <><Calendar value={fix.value} min={today()} onPick={(value) => setFix({ ...fix, value })} />{fix.value && <TextButton label="No date was agreed" onPress={() => setFix({ ...fix, value: null })} />}</>}
          <Field label="Why the change?" value={reason} onChangeText={setReason} placeholder="Owner asked for Wednesday" maxLength={200} error={fixError} hint="The first version is kept in the record." />
          <Primary label="Save correction" onPress={save} busy={busy} disabled={reason.trim().length < 3 || fix.value === fix.old || (fix.field === 'text' && (fix.value ?? '').trim().length < (fix.type === 'note' ? 10 : 3))} />
        </>)}
      </Sheet>
    </Screen>
  );
}
