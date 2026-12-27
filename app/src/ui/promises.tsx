import { useRouter } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '@/lib/api';
import { dueText, today } from '@/lib/format';
import { Empty, Loading, More, Notice, Row, Section, T, TabScreen, Tag } from './kit';
import { Night, Stats } from './night';
import { color, MARGIN, radius, space } from './theme';

export function Promises({ note }: { note: string }) {
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { data, error, loading, reload } = useApi('/commitments?limit=100');
  const items: any[] = data?.items ?? [];
  const open = items.filter((c) => ['open', 'in_progress'].includes(c.status)), day = today();
  const late = open.filter((c) => c.due_date && c.due_date < day);
  const soon = open.filter((c) => c.due_date && c.due_date >= day);
  const undated = open.filter((c) => !c.due_date);
  const closed = items.filter((c) => !open.includes(c));

  const rows = (list: any[]) =>
    list.map((c, i) => {
      const d = dueText(c);
      return (
        <Row
          key={c.id}
          last={i === list.length - 1}
          eyebrow={d.text}
          eyebrowTone={d.tone}
          title={c.description}
          sub={[c.outlet.name, c.responsible_name, c.status === 'in_progress' ? 'started' : null].filter(Boolean).join(', ')}
          onPress={() => router.push(`/promise/${c.id}` as any)}
        />
      );
    });

  return (
    <TabScreen
      refreshing={loading && !!data}
      onRefresh={reload}
      header={
        <Night style={{ paddingTop: inset.top + space.x2, paddingHorizontal: MARGIN, paddingBottom: space.x3 }}>
          <View style={s.heroTop}>
            <T v="small" c={color.nightMuted}>{note}</T>
            <View style={s.pill}>
              <T v="monoStrong" c={color.brandInverse}>{data ? `${open.length} OPEN` : 'LOADING'}</T>
            </View>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header" style={{ marginTop: space.x1 }}>Promises</T>
          <Stats
            items={[
              { value: data ? String(late.length) : '–', label: 'late' },
              { value: data ? String(soon.length) : '–', label: 'coming up' },
              { value: data ? String(undated.length) : '–', label: 'needs date' },
            ]}
          />
        </Night>
      }
    >
      {!data && (error ? <Notice icon={RefreshCw} tone="danger" title="Promises did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {data && !open.length && <Empty text="No open promises. They appear here after you submit a visit." />}
      {late.length > 0 && <Section first title="Late" right={late.some((c) => c.is_escalated) ? <Tag label="Escalated" tone="danger" /> : undefined}>{rows(late)}</Section>}
      {soon.length > 0 && <Section first={!late.length} title="Coming up">{rows(soon)}</Section>}
      {undated.length > 0 && <Section first={!late.length && !soon.length} title="Needs a date">{rows(undated)}</Section>}
      {closed.length > 0 && <View style={{ marginTop: 12 }}><More label={`Closed (${closed.length})`}>{rows(closed)}</More></View>}
    </TabScreen>
  );
}

const s = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pill: {
    backgroundColor: 'rgba(163,230,53,0.16)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.32)',
  },
});
