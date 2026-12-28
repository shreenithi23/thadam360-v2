import { GeistMono_400Regular } from '@expo-google-fonts/geist-mono/400Regular';
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono/500Medium';
import { InterTight_300Light } from '@expo-google-fonts/inter-tight/300Light';
import { InterTight_400Regular } from '@expo-google-fonts/inter-tight/400Regular';
import { InterTight_500Medium } from '@expo-google-fonts/inter-tight/500Medium';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { homeFor, SessionProvider, useSession } from '@/lib/session';
import { Intro, introSeen } from '@/ui/intro';
import { color } from '@/ui/theme';
import { ThemeProvider, useTheme } from '@/ui/theme-context';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Screens() {
  const { ready, session } = useSession();
  const { mode, isDark } = useTheme();
  const [fonts, fontError] = useFonts({ InterTight_300Light, InterTight_400Regular, InterTight_500Medium, GeistMono_400Regular, GeistMono_500Medium });
  const [intro, setIntro] = useState(() => !introSeen());
  const show = ready && (fonts || !!fontError);
  useEffect(() => { if (show) SplashScreen.hideAsync().catch(() => {}); }, [show]);
  if (!show) return null;
  const home = homeFor(session) as any;
  return (<View style={{ flex: 1, backgroundColor: color.night }}>
    <StatusBar style={intro || isDark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: color.canvas } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!session} redirectTo={home}><Stack.Screen name="sign-in" /></Stack.Protected>
      <Stack.Protected guard={session?.role === 'bdm'} redirectTo={home}>
        <Stack.Screen name="kolam" options={{ animation: 'fade' }} />
        <Stack.Screen name="(bdm)" options={{ animation: 'fade' }} /><Stack.Screen name="scan" /><Stack.Screen name="plan-edit" /><Stack.Screen name="stop/[id]" />
        <Stack.Screen name="visit/[id]/checked-in" options={{ gestureEnabled: false }} /><Stack.Screen name="visit/[id]/work" /><Stack.Screen name="visit/[id]/findings" /><Stack.Screen name="visit/[id]/owner" />
        <Stack.Screen name="visit/[id]/submitted" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={session?.role === 'manager'} redirectTo={home}><Stack.Screen name="(manager)" /><Stack.Screen name="add-outlet" /><Stack.Screen name="add-bdm" /><Stack.Screen name="sticker" /><Stack.Screen name="settings" /></Stack.Protected>
      <Stack.Protected guard={!!session} redirectTo={home}><Stack.Screen name="outlet/[id]" /><Stack.Screen name="promise/[id]" /><Stack.Screen name="visit/[id]/index" /></Stack.Protected>
    </Stack>
    {intro && <Intro onDone={() => setIntro(false)} />}
  </View>);
}
export default function Root() { return <SafeAreaProvider><ThemeProvider><SessionProvider><Screens /></SessionProvider></ThemeProvider></SafeAreaProvider>; }
