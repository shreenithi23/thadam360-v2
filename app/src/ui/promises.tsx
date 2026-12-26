import { useRouter } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { View } from 'react-native';
import { useApi } from '@/lib/api';
import { dueText, today } from '@/lib/format';
import { Empty, Loading, More, Notice, Row, Section, TabScreen, Tag } from './kit';

export function Promises({ note }: { note: string }) {
  const router = useRouter(), { data, error, loading, reload } = useApi('/commitments?limit=100'), items: any[] = data?.items ?? [];
  const open = items.filter((c) => ['open', 'in_progress'].includes(c.status)), day = today();
  const late = open.filter((c) => c.due_date && c.due_date < day), soon = open.filter((c) => c.due_date && c.due_date >= day), undated = open.filter((c) => !c.due_date), closed = items.filter((c) => !open.includes(c));
  const rows = (list: any[]) => list.map((c, i) => { const d = dueText(c); return <Row key={c.id} last={i === list.length - 1} eyebrow={d.text} eyebrowTone={d.tone} title={c.description} sub={[c.outlet.name, c.responsible_name, c.status === 'in_progress' ? 'started' : null].filter(Boolean).join(', ')} onPress={() => router.push(`/promise/${c.id}` as any)} />; });
  return (
    <TabScreen title="Promises" note={note} refreshing={loading && !!data} onRefresh={reload}>
      {!data && (error ? <Notice icon={RefreshCw} tone="danger" title="Promises did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {data && !open.length && <Empty text="No open promises. They appear here after you submit a visit." />}
      {late.length > 0 && <Section first title="Late" right={late.some((c) => c.is_escalated) ? <Tag label="Escalated" tone="danger" /> : undefined}>{rows(late)}</Section>}
      {soon.length > 0 && <Section first={!late.length} title="Coming up">{rows(soon)}</Section>}
      {undated.length > 0 && <Section first={!late.length && !soon.length} title="Needs a date">{rows(undated)}</Section>}
      {closed.length > 0 && <View style={{ marginTop: 24 }}><More label={`Closed (${closed.length})`}>{rows(closed)}</More></View>}
    </TabScreen>
  );
}
