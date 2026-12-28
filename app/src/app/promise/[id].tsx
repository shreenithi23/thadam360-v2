import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarDays, Check, CircleCheck, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, message, send, useApi } from '@/lib/api';
import { clock, dayMonth, dueText, istDate, longDay, OWNER, shortDay, today } from '@/lib/format';
import { Calendar } from '@/ui/calendar';
import { Field, Loading, More, Notice, Primary, Row, Screen, Secondary, Sheet, T, Tag, Tags, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const STATUS: Record<string, string> = { open: 'Open', in_progress: 'Started', completed: 'Completed', cancelled: 'Cancelled' };
function line(h: any): string {
  if (h.action === 'create') return 'Agreed';
  if (h.field === 'is_overdue') return 'Became late';
  if (h.field === 'is_escalated') return 'Escalated to the manager';
  if (h.field === 'due_date') return h.new_value ? `Date moved to ${dayMonth(h.new_value)}` : 'Date removed';
  if (h.field === 'status') return STATUS[h.new_value];
  if (h.field === 'resolution') return `“${h.new_value}”`;
  if (h.field === 'reschedule_count') return `Rescheduled ${h.new_value === 1 ? 'once' : `${h.new_value} times`}`;
  return h.field === 'description' ? 'Wording corrected' : 'Updated';
}
export default function Promise_() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { data: c, error, loading, reload, setData } = useApi(`/commitments/${id}`), log = useApi(`/commitments/${id}/history`);
  const [sheet, setSheet] = useState<null | 'done' | 'cancel' | 'date'>(null), [text, setText] = useState(''), [date, setDate] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (!c) return <Screen title="Promise">{error ? <Notice icon={RefreshCw} tone="danger" title="The promise did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />}</Screen>;
  const open = ['open', 'in_progress'].includes(c.status), due = dueText(c);
  const show = (s: typeof sheet) => { setSheet(s); setText(''); setDate(c.due_date); setProblem(null); };
  async function save(body: any) {
    setBusy(true); setProblem(null);
    try { setData(await send('PATCH', `/commitments/${id}`, body, { version: c.version })); setSheet(null); log.reload(); } catch (e) {
      if (e instanceof ApiError && e.current) setData(e.current);
      setProblem(e instanceof ApiError && e.status === 412 ? 'Someone else changed this promise. The latest version is loaded, so check it and save again.' : message(e));
    }
    setBusy(false);
  }
  return (
    <Screen eyebrow={c.outlet.name} title="Promise" refreshing={loading} onRefresh={() => { reload(); log.reload(); }}
      actions={open && (<><Primary label="Mark as completed" icon={Check} onPress={() => show('done')} /><Secondary label={c.due_date ? 'Change the date' : 'Set a date'} icon={CalendarDays} onPress={() => show('date')} /></>)}>
      <Tags><Tag label={due.text} tone={due.tone} />{c.is_escalated && open && <Tag label="Escalated" tone="warning" />}{c.status === 'in_progress' && <Tag label="Started" />}</Tags>
      <T v="titleM" style={{ marginTop: space.x2 }}>{c.description}</T>
      <T c={color.slate} style={{ marginTop: space.x1 }}>{c.responsible_name ?? OWNER[c.responsible_type] ?? 'Nobody named'}{c.due_date ? `, due ${longDay(c.due_date)}` : ''}</T>
      {c.resolution && <Notice icon={CircleCheck} tone={c.status === 'completed' ? 'positive' : 'neutral'} title={STATUS[c.status]} text={c.resolution} />}
      {problem && !sheet && <Notice icon={RefreshCw} tone="warning" title="Not saved" text={problem} />}
      <View style={{ borderTopWidth: 1, borderTopColor: color.ink, marginTop: space.x3 }}>
        <More label="History" open>
          {(log.data?.items ?? []).filter((h: any) => h.field !== 'reschedule_count').map((h: any, i: number) => <Row key={i} title={line(h)} sub={h.reason ? `${h.reason}. ${h.actor_type === 'manager' ? 'By the manager' : 'By the BDM'}, ${clock(h.at)}` : undefined} left={<T v="mono" c={color.slate}>{shortDay(istDate(h.at))}</T>} />)}
        </More>
        <More label="Reminder log">{c.reminders.map((r: any, i: number) => <Row key={i} title={{ due_tomorrow: 'Due tomorrow', overdue: 'Late', escalated: 'Escalated' }[r.kind as 'overdue']} sub={`${dayMonth(istDate(r.scheduled_for))}, ${clock(r.scheduled_for)}. ${r.sent_at ? 'Logged' : 'Not due yet'}`} />)}{!c.reminders.length && <T c={color.slate}>None. The app logs reminders here and does not send them.</T>}</More>
        {open && <More label="Other changes"><View style={{ gap: space.x1 }}>
          <Secondary label={c.status === 'open' ? 'Mark as started' : 'Move back to open'} disabled={busy} onPress={() => save({ status: c.status === 'open' ? 'in_progress' : 'open', reason: 'Status update' })} />
          <Secondary label="Cancel this promise" onPress={() => show('cancel')} />
        </View></More>}
        <Row title="Outlet brief" onPress={() => router.push(`/outlet/${c.outlet.id}` as any)} />
        {c.visit_id && <Row title="The visit it came from" onPress={() => router.push(`/visit/${c.visit_id}` as any)} />}
      </View>
      <Sheet open={sheet === 'done' || sheet === 'cancel'} title={sheet === 'done' ? 'What was done?' : 'Why cancel it?'} onClose={() => setSheet(null)}>
        <Field label={sheet === 'done' ? 'What was done' : 'Reason'} value={text} onChangeText={setText} multiline maxLength={200} placeholder={sheet === 'done' ? 'Handed over and explained' : ''} error={problem} hint="A closed promise cannot be opened again." />
        <Primary label={sheet === 'done' ? 'Mark as completed' : 'Cancel this promise'} busy={busy} disabled={text.trim().length < 5} onPress={() => save({ status: sheet === 'done' ? 'completed' : 'cancelled', resolution: text.trim(), reason: sheet === 'done' ? 'Completed' : 'Cancelled' })} />
      </Sheet>
      <Sheet open={sheet === 'date'} title={c.due_date ? 'Change the date' : 'Set a date'} onClose={() => setSheet(null)}>
        <Calendar value={date} min={today()} onPick={setDate} />
        <Field label="Reason" value={text} onChangeText={setText} maxLength={200} placeholder="Owner asked for Wednesday" error={problem} hint={c.due_date ? 'Moving a date twice escalates the promise.' : undefined} />
        <Primary label={date && date !== c.due_date ? `Save ${dayMonth(date)}` : 'Pick a new date'} busy={busy} disabled={!date || date === c.due_date || text.trim().length < 3} onPress={() => save({ due_date: date, reason: text.trim() })} />
      </Sheet>
    </Screen>
  );
}
