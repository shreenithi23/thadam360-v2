import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Check, Pencil, Plus, RefreshCw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { message, send, useApi } from '@/lib/api';
import { CATEGORY, dayMonth, KIND, OWNER, plural } from '@/lib/format';
import { FindingForm, type Finding } from '@/ui/finding-form';
import { Empty, Icon, Loading, Notice, Primary, Screen, Secondary, Sheet, T, Tag, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const blank: Finding = { kind: 'required_action', category: null, text: '', owner: 'bdm', due_date: null, certainty: 'confirmed' };

export default function Findings() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { data: v, error: loadError, reload } = useApi(`/visits/${id}`);
  const [list, setList] = useState<Finding[] | null>(null), [edit, setEdit] = useState<number | 'new' | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (v) setList(v.findings); }, [v]);
  const put = (i: number, f: Partial<Finding>) => setList(list!.map((x, n) => (n === i ? { ...x, ...f } : x)));
  const open = (list ?? []).filter((f) => f.state === 'draft').length, kept = (list ?? []).filter((f) => f.state === 'confirmed').length;

  async function next() {
    setBusy(true); setError(null);
    try { await send('PUT', `/visits/${id}/findings`, { findings: list!.map(({ id: fid, kind, category, text, owner, due_date, certainty, state }) => ({ id: fid, kind, category, text, owner, due_date, certainty, state })) }); router.push(`/visit/${id}/owner` as any); }
    catch (e) { setError(message(e)); }
    setBusy(false);
  }
  return (
    <Screen eyebrow={v?.outlet.name ?? 'From your note'} title={list ? `Check ${plural(list.length, 'finding')}` : 'Check findings'}
      actions={list && <Primary label={open ? `${plural(open, 'finding')} left to check` : kept ? 'Save and ask the owner' : 'Save and finish'} icon={open ? undefined : ArrowRight} disabled={open > 0} busy={busy} onPress={next} />}>
      {!list && (loadError ? <Notice icon={RefreshCw} tone="danger" title="The findings did not load" text={loadError} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {error && <Notice icon={RefreshCw} tone="danger" title="Not saved yet" text={error} />}
      {list && <T c={color.slate}>Keep only what is right. Nothing counts until you do.</T>}
      {list?.length === 0 && <Empty text="Your note had nothing to pull out. Add a finding, or finish with the note alone." />}
      {list?.map((f, i) => {
        const keep = f.state === 'confirmed', out = f.state === 'rejected';
        return (
          <View key={f.id ?? i} style={{ borderTopWidth: 1, borderTopColor: color.ink, marginTop: space.x2, paddingTop: space.x2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.x1 }}>
              <T v="monoStrong" c={color.slate} style={{ flexShrink: 1 }}>{KIND[f.kind]}{f.category ? `, ${CATEGORY[f.category]}` : ''}{f.owner ? `, ${f.owner === 'bdm' ? 'you' : OWNER[f.owner].toLowerCase()}` : ''}</T>
              {out ? <Tag label="Rejected" tone="danger" /> : f.due_date ? <Tag label={`Due ${dayMonth(f.due_date)}`} tone="brand" /> : f.certainty === 'tentative' ? <Tag label="Maybe" tone="warning" /> : null}
            </View>
            <T v="bodyStrong" c={out ? color.slate : color.ink} style={{ marginVertical: space.x1 }}>{f.text}</T>
            {f.kind === 'retailer_intent' && f.certainty === 'tentative' && !out && <T v="small" c={color.slate} style={{ marginBottom: space.x1 }}>Kept as a maybe, so it will not become a promise.</T>}
            <View style={{ flexDirection: 'row', gap: space.x1 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: keep }} aria-pressed={keep} onPress={() => put(i, { state: keep ? 'draft' : 'confirmed' })}
                style={{ flex: 1, minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: keep ? color.brand : color.rule, backgroundColor: keep ? color.brandSoft : color.canvas, flexDirection: 'row', gap: space.x1, alignItems: 'center', justifyContent: 'center' }}>
                <Icon as={Check} c={color.brandDark} /><T v="bodyStrong" c={color.brandDark}>{keep ? 'Kept' : 'Keep'}</T>
              </Pressable>
              <View style={{ flex: 1 }}><Secondary label="Edit" icon={Pencil} onPress={() => setEdit(i)} /></View>
            </View>
          </View>);
      })}
      {list && <TextButton label="Add a finding" icon={Plus} onPress={() => setEdit('new')} style={{ marginTop: space.x2 }} />}
      <Sheet open={edit !== null} title={edit === 'new' ? 'Add a finding' : 'Edit finding'} onClose={() => setEdit(null)}>
        {edit !== null && <FindingForm start={edit === 'new' ? blank : list![edit]} onSave={(f) => { edit === 'new' ? setList([...list!, f]) : put(edit, f); setEdit(null); }}
          onReject={edit === 'new' ? undefined : () => { put(edit, { state: 'rejected', category: list![edit].category }); setEdit(null); }} />}
      </Sheet>
    </Screen>
  );
}
