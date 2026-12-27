import { useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useApi } from '@/lib/api';
import { dayMonth, istDate, trendTag } from '@/lib/format';
import { Choices, Empty, Field, Loading, Notice, Row, Section, TabScreen } from '@/ui/kit';
import { OutletsMap } from '@/ui/outlets-map';

const FILTERS = [{ value: '', label: 'All' }, { value: 'dormant', label: 'Stopped' }, { value: 'declining', label: 'Declining' }, { value: 'growing', label: 'Growing' }];

export default function Outlets() {
  const router = useRouter(), [text, setText] = useState(''), [q, setQ] = useState(''), [trend, setTrend] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const { data, error, loading, reload } = useApi(`/outlets?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}${trend ? `&trend=${trend}` : ''}`);
  const items: any[] = data?.items ?? [];

  return (
    <TabScreen title="Outlets" refreshing={loading && !!data} onRefresh={reload}>
      <Field label="Search" value={text} onChangeText={setText} placeholder="Name or outlet code" autoCorrect={false} />
      <Choices value={trend} options={FILTERS} onChange={setTrend} />
      {data && items.length > 0 && (
        <OutletsMap items={items} onOpenOutlet={(o) => router.push(`/outlet/${o.id}` as any)} />
      )}
      {data && items.length > 0 && (
        <Section title="Matching outlets" right={`${items.length} shown`}>
          {items.map((o: any, i: number) => (
            <Row
              key={o.id}
              last={i === items.length - 1}
              title={o.name}
              eyebrow={trendTag(o).label}
              eyebrowTone={trendTag(o).tone}
              onPress={() => router.push(`/outlet/${o.id}` as any)}
              sub={o.status === 'closed' ? 'Closed' : o.last_visit_at ? `Last visit ${dayMonth(istDate(o.last_visit_at))}` : 'Never visited'}
            />
          ))}
        </Section>
      )}
      {data && !items.length && <Empty text={q ? `No outlet matches “${q}”.` : 'No outlets in this group.'} />}
      {!data && (error ? <Notice icon={Search} tone="danger" title="Outlets did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
    </TabScreen>
  );
}
