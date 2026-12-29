import { ArrowRight, Info } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { message } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Field, More, Notice, Primary, Secondary, T, TextButton } from '@/ui/kit';
import { Night } from '@/ui/night';
import { cardShadow, color, MARGIN, radius, space } from '@/ui/theme';

/** On a laptop the form stays the width of a phone. */
const column = { width: '100%', maxWidth: 480, alignSelf: 'center' } as const;

export default function SignIn() {
  const { signIn, base, setBase, notice } = useSession(), inset = useSafeAreaInsets();
  const [manager, setManager] = useState(false), [code, setCode] = useState(''), [pin, setPin] = useState(''), [password, setPassword] = useState('');
  const [url, setUrl] = useState(base), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const ready = manager ? !!password : !!code.trim() && /^\d{4,6}$/.test(pin);

  async function go() {
    setBusy(true); setError(null);
    try {
      if (url !== base) await setBase(url);
      await signIn(manager ? 'manager' : 'bdm', manager ? { password } : { bdm_code: code.trim(), pin });
    } catch (e) { setError(message(e)); setBusy(false); }
  }
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: color.canvas }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <Night style={{ minHeight: 280, justifyContent: 'flex-end', padding: MARGIN, paddingTop: inset.top + space.x3, paddingBottom: space.x4 }}>
          <View style={column}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x1, marginBottom: space.x2 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: color.nightRaised, borderWidth: 1, borderColor: 'rgba(163,230,53,0.45)', alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={24} height={24} viewBox="0 0 1024 1024">
                <Circle cx={512} cy={512} r={320} fill="none" stroke={color.brand} strokeWidth={64} />
                <Path d="M 332 692 Q 390 420 512 512 T 692 332" fill="none" stroke={color.brandMuted} strokeWidth={52} strokeLinecap="round" />
                <Circle cx={332} cy={692} r={62} fill={color.brand} />
                <Circle cx={692} cy={332} r={62} fill={color.brand} />
                <Circle cx={512} cy={512} r={76} fill={color.night} stroke={color.brand} strokeWidth={52} />
                <Circle cx={512} cy={512} r={24} fill={color.brand} />
              </Svg>
            </View>
            <T v="heading" c={color.white}>தடம்360</T>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header">{manager ? 'See which visits you can trust.' : 'Plan the beat. Prove the visit.'}</T>
          <T v="small" c={color.nightMuted} style={{ marginTop: space.x1 }}>{manager ? 'Pipeline integrity, team progress & follow-ups.' : 'Smart routing, verified check-ins & voice notes.'}</T>
          </View>
        </Night>
        <View style={{ ...column, maxWidth: 480 + 2 * MARGIN, paddingHorizontal: MARGIN, marginTop: -space.x3, paddingBottom: space.x2 + inset.bottom }}>
          <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.x2, borderWidth: 1, borderColor: 'rgba(15,24,19,0.05)', ...cardShadow }}>
            {notice && <Notice icon={Info} title={notice} />}
            {manager
              ? <Field label="Manager password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" onSubmitEditing={() => ready && go()} error={error} />
              : (<>
                <Field label="BDM code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} autoComplete="username" maxLength={20} />
                <Field label="PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} secureTextEntry keyboardType="number-pad" autoComplete="current-password" maxLength={6} onSubmitEditing={() => ready && go()} error={error} />
              </>)}
            <Primary label="Sign in" icon={ArrowRight} onPress={go} disabled={!ready} busy={busy} />
            <TextButton label={manager ? 'I am a BDM' : 'Sign in as a manager'} onPress={() => { setManager(!manager); setError(null); }} style={{ marginTop: space.x1 }} />
          </View>
          {/* Only a phone build that was given no server ever sees this. */}
          {!base && <View style={{ marginTop: space.x2 }}>
            <More label="Server address" open>
              <Field label="Address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.20:4000" hint="Your தடம்360 server prints this when it starts." />
              <Secondary label="Save address" disabled={url === base} onPress={() => setBase(url)} />
            </More>
          </View>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
