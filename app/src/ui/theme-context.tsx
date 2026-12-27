import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { applyTheme, color, type ThemeMode, type ThemePreference } from './theme';

const KEY = 'theme_preference';

type ThemeCtx = {
  preference: ThemePreference;
  mode: ThemeMode;
  isDark: boolean;
  setPreference: (p: ThemePreference) => void;
};

const Ctx = createContext<ThemeCtx>({
  preference: 'light',
  mode: 'light',
  isDark: false,
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPrefState] = useState<ThemePreference>('light');

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setPrefState(v);
      })
      .catch(() => {});
  }, []);

  const mode: ThemeMode = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;

  // Apply synchronously before rendering children so every read of `color` and `tones` matches.
  applyTheme(mode);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.colorScheme = mode;
      document.body.style.backgroundColor = color.canvas;
    }
  }, [mode]);

  const setPreference = (p: ThemePreference) => {
    setPrefState(p);
    AsyncStorage.setItem(KEY, p).catch(() => {});
  };

  const value = useMemo<ThemeCtx>(
    () => ({ preference, mode, isDark: mode === 'dark', setPreference }),
    [preference, mode],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
