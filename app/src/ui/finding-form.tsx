import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { CATEGORY, KIND, longDay, OWNER, today } from '@/lib/format';
import { Calendar } from './calendar';
import { Choices, Field, Notice, Primary, Secondary, TextButton } from './kit';

const opts = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label }));
export type Finding = { id?: string; kind: string; category: string | null; text: string; owner: string | null; due_date: string | null; certainty: string; state?: string; source_quote?: string | null; from_note?: string | null };

export function FindingForm({ start, onSave, onReject }: { start: Finding; onSave: (f: Finding) => void; onReject?: () => void }) {
  const [f, set] = useState(start), [cal, setCal] = useState(false), put = (p: Partial<Finding>) => set({ ...f, ...p }), barrier = f.kind === 'barrier';
  return (<>
    <Field label="What was said or agreed" value={f.text} onChangeText={(text) => put({ text })} multiline maxLength={300} />
    <Choices label="Kind" value={f.kind} options={opts(KIND)} onChange={(kind) => put({ kind })} />
    {barrier ? <Choices label="About" value={f.category} options={opts(CATEGORY)} onChange={(category) => put({ category })} /> : (<>
      <Choices label="Who will do it" value={f.owner} options={opts({ ...OWNER, bdm: 'Me' })} onChange={(owner) => put({ owner })} />
      <Secondary label={f.due_date ? longDay(f.due_date) : 'Set a due date'} icon={CalendarDays} onPress={() => setCal(!cal)} />
      {cal && <Calendar value={f.due_date} min={today()} onPick={(due_date) => { put({ due_date }); setCal(false); }} />}
      {f.due_date && <TextButton label="No date was agreed" onPress={() => put({ due_date: null })} />}
      {f.due_date && f.due_date === start.due_date && f.source_quote && <Notice icon={CalendarDays} title="Date worked out from your note" text={`“${f.source_quote}”. Clear it if no date was agreed.`} />}
    </>)}
    <Choices label="How sure is it" value={f.certainty} options={[{ value: 'confirmed', label: 'Confirmed' }, { value: 'tentative', label: 'Maybe' }]} onChange={(certainty) => put({ certainty })} />
    <Primary label="Save and keep" disabled={f.text.trim().length < 3 || (barrier && !f.category)} onPress={() => onSave({ ...f, text: f.text.trim(), category: barrier ? f.category : null, state: 'confirmed' })} />
    {onReject && <TextButton label="Reject this finding" tone="danger" onPress={onReject} />}
  </>);
}
