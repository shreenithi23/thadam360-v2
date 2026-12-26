import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useApi } from '@/lib/api';
import { addDays, clock, EXCEPTION, LABEL, longDay, minutes, today } from '@/lib/format';
import { Empty, IconButton, Loading, Notice, Row, Section, T, TabScreen, Tag } from '@/ui/kit';

export default function Visits() {
  const router = useRouter(), [day, setDay] = useState(today()), { data, error, loading, reload } = useApi(`/dashboard/evidence?date=${day}`), items: any[] = data?.items ?? [];
  const look = items.filter((v) => v.label !== 'corroborated' || v.exceptions.length || v.acknowledgment_status === 'disputed'), fine = items.filter((v) => !look.includes(v));
  const row = (v: any) => <Row key={v.visit_id} title={v.outlet.name} onPress={() => router.push(`/visit/${v.visit_id}` as any)} right={<Tag {...{ label: LABEL[v.label].name, tone: LABEL[v.label].tone }} />}
    sub={[`${v.bdm.name}, ${clock(v.checkin_at)}`, v.status === 'submitted' ? minutes(v.duration_seconds) : 'not submitted', ...v.exceptions.map((x: string) => EXCEPTION[x]), v.acknowledgment_status === 'disputed' && 'Owner disagrees'].filter(Boolean).join('. ')} />;
  return (
    <TabScreen title="Visits" note={data ? `${items.length} visits` : undefined} refreshing={loading && !!data} onRefresh={reload}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: -12, marginTop: -8 }}>
        <IconButton as={ChevronLeft} label="Day before" onPress={() => setDay(addDays(day, -1))} /><T v="bodyStrong" style={{ flex: 1, textAlign: 'center' }}>{longDay(day)}</T>
        {day < today() ? <IconButton as={ChevronRight} label="Day after" onPress={() => setDay(addDays(day, 1))} /> : <View style={{ width: 48 }} />}
      </View>
      {!data && (error ? <Notice icon={RefreshCw} tone="danger" title="Visits did not load" text={error} action={{ label: 'Try again', onPress: reload }} /> : <Loading />)}
      {data && !items.length && <Empty text="No visits on this day." />}
      {look.length > 0 && <Section first title="Needs a look">{look.map(row)}</Section>}
      {fine.length > 0 && <Section first={!look.length} title="Proven">{fine.map(row)}</Section>}
    </TabScreen>
  );
}
