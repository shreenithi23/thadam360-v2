import AsyncStorage from '@react-native-async-storage/async-storage';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Check, CloudOff, Mic, Minus, RefreshCw, Sparkles, Square, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { message, Offline, remember, send, sendOrQueue, uploadAudio, useApi } from '@/lib/api';
import { clock } from '@/lib/format';
import { Choices, Empty, Field, Icon, Loading, Notice, Primary, Screen, Secondary, Sheet, T } from '@/ui/kit';
import { color, radius, space, type } from '@/ui/theme';

const STATUS = [{ value: 'done', label: 'Done' }, { value: 'not_today', label: 'Not today' }, { value: 'blocked', label: 'Blocked' }, { value: 'pending', label: 'To do' }];
const LOOK: Record<string, { bg: string; border: string; icon: any; c: string }> = {
  pending: { bg: color.canvas, border: color.control, icon: null, c: color.ink }, done: { bg: color.brand, border: color.brand, icon: Check, c: color.brandInk },
  blocked: { bg: color.redSoft, border: color.red, icon: X, c: color.red }, not_today: { bg: color.subtle, border: color.slate, icon: Minus, c: color.slate },
};

export default function Work() {
  const { id } = useLocalSearchParams<{ id: string }>(), router = useRouter(), url = `/visits/${id}`;
  const visit = useApi(url), list = useApi(`${url}/checklist`), v = visit.data;
  const [note, setNote] = useState<string | null>(null), [open, setOpen] = useState<any>(null), [itemNote, setItemNote] = useState(''), [itemStatus, setItemStatus] = useState('pending');
  const [error, setError] = useState<{ title: string; text?: string } | null>(null), [busy, setBusy] = useState(false), draftKey = `draft:${id}`, loaded = useRef(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false), [transcribing, setTranscribing] = useState(false);

  async function toggleRecord() {
    setError(null);
    if (!recording) {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          setError({ title: 'Microphone access is off', text: 'Allow microphone access in Settings to record a voice note.' });
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
      } catch (e) {
        setError({ title: 'Could not start recording', text: message(e) });
      }
      return;
    }
    setRecording(false);
    setTranscribing(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) throw new Error('No audio was recorded. Try again.');
      const savedLang = await AsyncStorage.getItem('voice_note_language');
      const lang: 'ta' | 'en' | 'mixed' = savedLang === 'ta' || savedLang === 'en' ? savedLang : 'mixed';
      const res = await uploadAudio(`${url}/audio`, uri, lang);
      const spoken = (res?.text ?? res?.transcript_raw ?? '').trim();
      if (spoken) {
        const current = (note ?? '').trim();
        write(current ? `${current}\n${spoken}` : spoken);
      } else {
        setError({ title: 'Voice note was not transcribed', text: res?.message ?? 'Type the note instead.' });
      }
    } catch (e) {
      setError(e instanceof Offline ? { title: 'No connection', text: 'Transcription needs a connection. You can type your note now.' } : { title: 'Could not transcribe voice note', text: message(e) });
    }
    setTranscribing(false);
  }

  // The note is kept on the phone as it is typed, so a closed app loses nothing.
  useEffect(() => { if (!v || loaded.current) return; loaded.current = true; AsyncStorage.getItem(draftKey).then((d) => setNote(d ?? v.note?.text ?? '')); }, [v]);
  const write = (t: string) => { setNote(t); AsyncStorage.setItem(draftKey, t); };
  useEffect(() => { if (v?.status === 'submitted') router.replace(`/visit/${id}` as any); }, [v?.status]);

  async function mark(item: any, change: { status: string; note?: string | null }) {
    const before = list.data, after = { ...before, items: before.items.map((i: any) => (i.id === item.id ? { ...i, ...change } : i)) };
    list.setData(after); remember(`${url}/checklist`, after);
    try { await sendOrQueue('PATCH', `${url}/checklist/${item.id}`, change, `Checklist at ${v?.outlet.name}`); } catch (e) { list.setData(before); setError({ title: 'That was not saved', text: message(e) }); }
  }
  async function review() {
    setBusy(true); setError(null);
    const text = note!.trim();
    try {
      if (text !== v.note?.text) await send('PUT', `${url}/note`, { text, source: 'typed', language: 'mixed' });
      if (text !== v.note?.text || !v.findings.length) await send('POST', `${url}/findings/extract`);
      router.push(`/visit/${id}/findings` as any);
    } catch (e) { setError(e instanceof Offline ? { title: 'Your note is safe on this phone', text: 'Findings need a connection. Come back to this visit from Today when you have signal.' } : { title: 'The findings did not load', text: message(e) }); }
    setBusy(false);
  }
  if (!v) return <Screen title="Visit">{visit.error ? <Notice icon={RefreshCw} tone="danger" title="The visit did not load" text={visit.error} action={{ label: 'Try again', onPress: visit.reload }} /> : <Loading />}</Screen>;
  const items: any[] = list.data?.items ?? [], short = (note ?? '').trim().length < 10;

  return (
    <Screen eyebrow={v.checkin_at ? `In the visit since ${clock(v.checkin_at)}` : 'In the visit'} title={v.outlet.name} onBack={() => router.dismissTo('/today')}
      actions={<Primary label={short ? 'Write a note to go on' : 'Review findings'} icon={short ? undefined : ArrowRight} disabled={short} busy={busy} onPress={review} />}>
      {error && <Notice icon={CloudOff} tone="warning" {...error} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T v="titleM" style={{ flex: 1 }} accessibilityRole="header">Checklist</T>
        {list.data?.generated_by === 'agent' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: color.brandSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Icon as={Sparkles} size={12} c={color.brandDark} />
            <T v="monoStrong" c={color.brandDark}>AI</T>
          </View>
        )}
        <T v="mono" c={color.slate}>{items.length ? `${items.filter((i) => i.status !== 'pending').length} of ${items.length}` : ''}</T>
      </View>
      {!list.data && (list.error ? <Empty text="The checklist loads when you have signal. You can write your note now." /> : <Loading />)}
      {items.map((i) => {
        const l = LOOK[i.status];
        return (
          <View key={i.id} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: color.rule }}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={i.prompt} accessibilityState={{ checked: i.status === 'done' }} aria-checked={i.status === 'done'} onPress={() => mark(i, { status: i.status === 'done' ? 'pending' : 'done' })}
              style={{ width: 48, minHeight: 64, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 24, height: 24, borderRadius: 4, borderWidth: 1.5, borderColor: l.border, backgroundColor: l.bg, alignItems: 'center', justifyContent: 'center' }}>{l.icon && <Icon as={l.icon} size={16} c={l.c} />}</View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityHint="Opens other answers and a note" onPress={() => { setOpen(i); setItemStatus(i.status); setItemNote(i.note ?? ''); }} style={{ flex: 1, minHeight: 64, paddingVertical: space.x1, justifyContent: 'center' }}>
              <T v="bodyStrong">{i.prompt}</T><T v="small" c={i.status === 'blocked' ? color.red : color.slate}>{i.status === 'blocked' ? `Blocked${i.note ? ': ' + i.note : ''}` : i.status === 'not_today' ? `Not today${i.note ? ': ' + i.note : ''}` : i.note || i.why}</T>
            </Pressable>
          </View>);
      })}
      {items.length > 0 && <T v="small" c={color.slate} style={{ marginTop: space.x1 }}>Tap an item’s text to mark it blocked or not today.</T>}

      <View style={{ backgroundColor: color.night, padding: space.x2, borderRadius: radius.lg, borderWidth: 1, borderColor: color.nightRule }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><T v="heading" c={color.white} style={{ flex: 1 }}>Visit note</T><View style={{ backgroundColor: 'rgba(163,230,53,0.16)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}><T v="monoStrong" c={color.brandInverse}>Tamil or English</T></View></View>
        <TextInput accessibilityLabel="Visit note" multiline value={note ?? ''} onChangeText={write} maxLength={4000} maxFontSizeMultiplier={1.6} placeholderTextColor={color.nightMuted}
          placeholder="What did the owner say? What did you promise, and by when?" style={[type.body, { color: color.white, outlineWidth: 0, minHeight: 120, textAlignVertical: 'top', paddingVertical: space.x1, paddingHorizontal: 0 }]} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x1, marginTop: space.x1 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Stop recording' : 'Record voice note'} disabled={transcribing} onPress={toggleRecord}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.x1, paddingVertical: 11, paddingHorizontal: space.x2, borderRadius: radius.pill, backgroundColor: recording ? color.red : color.brand, opacity: transcribing ? 0.6 : 1 }}>
            {transcribing ? <ActivityIndicator size="small" color={color.brandInk} /> : <Icon as={recording ? Square : Mic} size={16} c={recording ? color.white : color.brandInk} />}
            <T v="smallStrong" c={recording ? color.white : color.brandInk}>{transcribing ? 'Transcribing…' : recording ? 'Stop & transcribe' : 'Record voice note'}</T>
          </Pressable>
          <T v="small" c={color.nightMuted} style={{ flex: 1 }}>{recording ? 'Listening… tap to finish.' : 'Or type above.'}</T>
        </View>
      </View>
      <Sheet open={!!open} title="Checklist item" onClose={() => setOpen(null)}>
        <T style={{ marginBottom: space.x2 }}>{open?.prompt}</T>
        <T v="small" c={color.slate} style={{ marginBottom: space.x2 }}>{open?.why}</T>
        <Choices value={itemStatus} options={STATUS} onChange={setItemStatus} />
        <Field label="Note (optional)" value={itemNote} onChangeText={setItemNote} maxLength={280} />
        <Secondary label="Save" onPress={() => { mark(open, { status: itemStatus, note: itemNote.trim() }); setOpen(null); }} />
      </Sheet>
    </Screen>
  );
}
