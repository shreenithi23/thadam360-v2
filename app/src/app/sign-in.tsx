import { ArrowRight, Info } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polygon } from 'react-native-svg';
import { message } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Field, More, Notice, Primary, Secondary, T, TextButton } from '@/ui/kit';
import { Night } from '@/ui/night';
import { cardShadow, color, MARGIN, radius, space } from '@/ui/theme';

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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x1, marginBottom: space.x2 }}>
            <View style={{ width: 32, height: 32, borderRadius: radius.sm, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M7 5.5h10v2.6H9.6V11H14v2.6H9.6v4.9H7zM15.4 15.9H18v2.6h-2.6z" fill={color.brandInk} /></Svg>
            </View>
            <T v="heading" c={color.white}>Thadam360</T>
          </View>
          <T v="titleL" c={color.white} accessibilityRole="header">{manager ? 'See which visits you can trust.' : 'Plan the beat. Prove the visit.'}</T>
          <T v="small" c={color.nightMuted} style={{ marginTop: space.x1 }}>{manager ? 'Pipeline integrity, team progress & follow-ups.' : 'Smart routing, verified check-ins & voice notes.'}</T>
        </Night>
        <View style={{ paddingHorizontal: MARGIN, marginTop: -space.x3, paddingBottom: space.x2 + inset.bottom }}>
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
          <View style={{ marginTop: space.x2 }}>
            <More label="Server address" open={!base}>
              <Field label="Address" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.20:4000" hint="Your Thadam360 server prints this when it starts." />
              <Secondary label="Save address" disabled={url === base} onPress={() => setBase(url)} />
            </More>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
