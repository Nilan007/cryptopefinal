import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';

export interface AppColors {
  mode: ThemeMode;
  bg: string;
  card: string;
  cardSoft: string;
  navy: string;
  primary: string;
  primaryLight: string;
  accent: string;
  text: string;
  muted: string;
  border: string;
  success: string;
  danger: string;
  warning: string;
  gauge1: string;
  gauge2: string;
  gauge3: string;
  navBg: string;
  navActiveBg: string;
  pillBg: string;
}

export const DARK_COLORS: AppColors = {
  mode: 'dark',
  bg: '#070510',
  card: 'rgba(17, 14, 31, 0.92)',
  cardSoft: 'rgba(26, 20, 48, 0.85)',
  navy: '#0B081A',
  primary: '#8B5CF6',
  primaryLight: 'rgba(139, 92, 246, 0.16)',
  accent: '#A78BFA',
  text: '#FFFFFF',
  muted: '#9B95B5',
  border: 'rgba(139, 92, 246, 0.24)',
  success: '#22C55E',
  danger: '#EF4444',
  warning: '#F59E0B',
  gauge1: '#F97316',
  gauge2: '#8B5CF6',
  gauge3: '#38BDF8',
  navBg: '#0B081A',
  navActiveBg: 'rgba(139, 92, 246, 0.22)',
  pillBg: 'rgba(255, 255, 255, 0.08)',
};

/** Screenshot 2 Theme: Crisp White + Vibrant Orange + Deep Navy */
export const LIGHT_COLORS: AppColors = {
  mode: 'light',
  bg: '#F4F6FA',
  card: '#FFFFFF',
  cardSoft: '#F8FAFC',
  navy: '#0F1E3D',
  primary: '#F97316',
  primaryLight: 'rgba(249, 115, 22, 0.12)',
  accent: '#0F1E3D',
  text: '#0F1E3D',
  muted: '#64748B',
  border: '#E2E8F0',
  success: '#16A34A',
  danger: '#DC2626',
  warning: '#EA580C',
  gauge1: '#F97316',
  gauge2: '#0F1E3D',
  gauge3: '#94A3B8',
  navBg: '#FFFFFF',
  navActiveBg: 'rgba(249, 115, 22, 0.14)',
  pillBg: '#FFFFFF',
};

const STORAGE_KEY = 'cpay_theme_mode_v1';

interface ThemeCtx {
  mode: ThemeMode;
  colors: AppColors;
  isLight: boolean;
  setMode: (m: ThemeMode) => void;
  toggleMode: () => void;
}

const Ctx = createContext<ThemeCtx>({
  mode: 'dark',
  colors: DARK_COLORS,
  isLight: false,
  setMode: () => undefined,
  toggleMode: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark') setModeState(v);
      })
      .catch(() => undefined);
  }, []);

  const setMode = (m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(STORAGE_KEY, m).catch(() => undefined);
  };

  const toggleMode = () => setMode(mode === 'dark' ? 'light' : 'dark');
  const colors = mode === 'light' ? LIGHT_COLORS : DARK_COLORS;

  return (
    <Ctx.Provider value={{ mode, colors, isLight: mode === 'light', setMode, toggleMode }}>
      {children}
    </Ctx.Provider>
  );
}

export function useTheme() {
  return useContext(Ctx);
}
