import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, CircleCheck, Clock, Lock, MessageCircle, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { message, recall, send, useApi } from '@/lib/api';
import { ACK, dayMonth } from '@/lib/format';
import { submitVisit } from '@/lib/submit';
import { useSession } from '@/lib/session';
import { Field, Loading, Notice, Primary, Row, Screen, Secondary, Section, Sheet, T, TextButton } from '@/ui/kit';
import { color, space } from '@/ui/theme';

const ORDER = ['distributor_commitment', 'retailer_intent', 'required_action', 'barrier'];

export default function Owner() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { session, demo, shopGps } = useSession(), { data: v, error: loadError, reload } = useApi(`/visits/${id}`);
  const [sheet, setSheet] = useState<null | 'phone' | 'wrong' | 'away'>(null), [name, setName] = useState(''), [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (!v) return <Screen title="Owner confirms">{loadError ? <Notice icon={RefreshCw} tone="danger" title="The visit did not load" text={loadError} action={{ label: 'Try again', onPress: reload }} /> : <Loading />}</Screen>;

  const kept = ORDER.flatMap((k) => v.findings.filter((f: any) => f.kind === k && f.state === 'confirmed')), first = session!.bdm!.name.split(' ')[0];
  const ack = v.acknowledgment?.status === 'expired' ? null : v.acknowledgment, waiting = ack?.status === 'pending' && ack.channel === 'link', answered = ack && ack.status !== 'pending';
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(message(e)); } setBusy(false); };

  const link = () => run(async () => {
    const a = await send('POST', `/visits/${id}/acknowledgment`, { channel: 'link' });
    const text = `Vanakkam! ${first} visited ${v.outlet.name} today. Please check what we agreed: ${a.url}`;
    await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(() => Share.share({ message: text }));
    await reload();
  });
  const record = (status: string) => run(async () => {
    await send('POST', `/visits/${id}/acknowledgment`, { channel: 'assisted' });
    await send('POST', `/visits/${id}/acknowledgment/record`, { status, responder_name: name.trim() || null, comment: status === 'disputed' ? comment.trim() : null });
    setSheet(null); await reload();
  });
  const submit = () => run(async () => {
    const brief = shopGps && demo ? (await recall(`/outlets/${v.outlet.id}/brief`))?.outlet : null;
    await submitVisit(id, brief);
    router.dismissTo('/today'); router.push(`/visit/${id}/submitted` as any);
  });
  const agreed = kept.map((f: any, i: number) => <Row key={f.id} last={i === kept.length - 1} eyebrow={f.kind === 'distributor_commitment' ? (f.owner === 'distributor' ? 'We will do' : `${first} will do`) : f.kind === 'retailer_intent' ? 'You said' : f.kind === 'barrier' ? 'Problem noted' : 'Next step'} title={f.text} sub={f.due_date ? `By ${dayMonth(f.due_date)}` : undefined} />);

  return (
    <Screen eyebrow={v.outlet.name} title={kept.length ? 'Owner confirms' : 'Finish the visit'} refreshing={false} onRefresh={reload}
      actions={!kept.length || answered || waiting ? (<>
        <Primary label="Submit the visit" icon={ArrowRight} onPress={submit} busy={busy} />
        {waiting && <Secondary label="Check for an answer" icon={RefreshCw} onPress={reload} />}
        {waiting && <TextButton label="Owner is here, or said no" onPress={() => setSheet('away')} />}
        {answered && <TextButton label="Ask the owner again" onPress={link} disabled={busy} />}
      </>) : (<>
        <Primary label="Send link on WhatsApp" icon={MessageCircle} onPress={link} busy={busy} />
        <Secondary label="Confirm on this phone" onPress={() => setSheet('phone')} disabled={busy} />
        <TextButton label="Owner declined or is not here" onPress={() => setSheet('away')} disabled={busy} />
      </>)}>
      {error && !sheet && <Notice icon={RefreshCw} tone="danger" title="That did not go through" text={error} />}
      {answered && <Notice icon={CircleCheck} tone={ack.status === 'acknowledged' ? 'positive' : 'warning'} title={ACK[ack.status] + (ack.responder_name ? `: ${ack.responder_name}` : '')} text={ack.comment ? `“${ack.comment}”. Go back to change the findings, or submit as it is.` : ack.channel === 'assisted' && ack.status === 'acknowledged' ? 'Shown as assisted, because it was answered on your phone.' : undefined} />}
      {waiting && <Notice icon={Clock} title="Waiting for the owner" text="The link works for 24 hours. You can submit now, and the answer is added when it comes." />}
      {kept.length ? (<>
        <Section first title="They will see">{agreed}</Section>
        <Notice icon={Lock} title="No billing, dues or scores" text="The link opens without a login and takes one answer." />
      </>) : <T c={color.slate}>There is nothing for the owner to confirm. Submitting saves your note and checklist. After that, changes are kept as corrections.</T>}

      <Sheet open={sheet === 'phone' || sheet === 'wrong'} title={sheet === 'wrong' ? 'What is wrong?' : 'Hand the phone to the owner'} onClose={() => setSheet(null)}>
        {sheet === 'phone' ? (<>
          <T v="titleM">{first} visited your shop today</T>{agreed}
          <View style={{ height: space.x2 }} />
          <Field label="Your name (optional)" value={name} onChangeText={setName} maxLength={80} error={error} />
          <Primary label="Yes, this is right" onPress={() => record('acknowledged')} busy={busy} /><TextButton label="Something is wrong" onPress={() => setSheet('wrong')} />
        </>) : (<>
          <Field label="Tell us what to change" value={comment} onChangeText={setComment} multiline maxLength={500} error={error} />
          <Primary label="Send" onPress={() => record('disputed')} disabled={!comment.trim()} busy={busy} /><TextButton label="Go back" onPress={() => setSheet('phone')} />
        </>)}
      </Sheet>
      <Sheet open={sheet === 'away'} title="What happened?" onClose={() => setSheet(null)}>
        <View style={{ gap: space.x1 }}>
          {error && <T c={color.red}>{error}</T>}
          {waiting && <Secondary label="Owner is here: confirm on this phone" onPress={() => setSheet('phone')} />}
          <Secondary label="Owner is not here" onPress={() => record('unavailable')} disabled={busy} /><Secondary label="Owner declined to confirm" onPress={() => record('declined')} disabled={busy} />
        </View>
      </Sheet>
    </Screen>
  );
}
