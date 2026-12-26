import { useRouter } from 'expo-router';
import { CircleCheck, LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { message, send } from '@/lib/api';
import { useSession } from '@/lib/session';
import { More, Notice, Row, Secondary, T, TabScreen } from '@/ui/kit';
import { space } from '@/ui/theme';

const JOBS = [['overdue', 'Mark late promises'], ['reminders', 'Log reminders that are due'], ['auto_close', 'Close visits open for 4 hours'], ['expire_acks', 'Expire old owner links']];

export default function Account() {
  const router = useRouter(), { signOut, base } = useSession(), [done, setDone] = useState<string | null>(null), [busy, setBusy] = useState(false);
  async function run([job, label]: string[]) {
    setBusy(true);
    try { const { result } = await send('POST', `/admin/jobs/${job}/run`); const n = Object.values(result).reduce((s: number, v: any) => s + (typeof v === 'number' ? v : 0) + (Array.isArray(v) && !('reminders_logged' in result) ? v.length : 0), 0); setDone(`${label}: ${n} changed`); } catch (e) { setDone(message(e)); }
    setBusy(false);
  }
  return (
    <TabScreen title="Manager" note="shared sign-in">
      <Row title="Reissue a sticker" sub="Replace a lost or copied counter sticker" onPress={() => router.push('/sticker')} />
      <Row title="Planning rules" sub="Score weights, plan size and GPS limits" onPress={() => router.push('/settings')} />
      <More label="Run a scheduled job now"><View style={{ gap: space.x1 }}>{done && <Notice icon={CircleCheck} tone="neutral" title={done} />}{JOBS.map((j) => <Secondary key={j[0]} label={j[1]} disabled={busy} onPress={() => run(j)} />)}</View></More>
      <More label="Server address"><T>{base}</T><T v="small">Sign out to change it.</T></More>
      <View style={{ height: space.x3 }} /><Secondary label="Sign out" icon={LogOut} onPress={signOut} />
    </TabScreen>
  );
}
