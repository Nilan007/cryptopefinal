import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, Profile, setSessionExpiredHandler } from './api';
import { clearTokens, disableBiometricPin, getDeviceId, getTokens, saveTokens } from './storage';

export const CACHED_USER_NAME_KEY = 'cpay_last_user_name_v1';

type State = { loading: boolean; loggedIn: boolean; profile: Profile | null };

interface AuthCtx extends State {
  requestOtp(phone: string): Promise<{ devOtp?: string }>;
  verifyOtp(phone: string, code: string): Promise<Profile | null>;
  reloadProfile(): Promise<Profile | null>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ loading: true, loggedIn: false, profile: null });

  const reloadProfile = useCallback(async () => {
    try {
      const profile = await api.get<Profile>('/v1/me');
      if (profile?.name?.trim()) {
        AsyncStorage.setItem(CACHED_USER_NAME_KEY, profile.name.trim()).catch(() => undefined);
      }
      setState({ loading: false, loggedIn: true, profile });
      return profile;
    } catch {
      setState({ loading: false, loggedIn: false, profile: null });
      return null;
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      AsyncStorage.removeItem(CACHED_USER_NAME_KEY).catch(() => undefined);
      setState({ loading: false, loggedIn: false, profile: null });
    });
    (async () => {
      const { refresh } = await getTokens();
      if (!refresh) return setState({ loading: false, loggedIn: false, profile: null });
      await reloadProfile();
    })();
  }, [reloadProfile]);

  const requestOtp = useCallback((phone: string) => api.post<{ devOtp?: string }>('/v1/auth/otp/request', { phone }), []);

  const verifyOtp = useCallback(
    async (phone: string, code: string) => {
      const deviceId = await getDeviceId();
      const res = await api.post<{ accessToken: string; refreshToken: string }>('/v1/auth/otp/verify', {
        phone,
        code,
        deviceId,
        deviceName: 'Android',
      });
      await saveTokens(res.accessToken, res.refreshToken);
      return reloadProfile();
    },
    [reloadProfile],
  );

  const logout = useCallback(async () => {
    await api.post('/v1/auth/logout').catch(() => undefined);
    await clearTokens();
    await disableBiometricPin();
    await AsyncStorage.removeItem(CACHED_USER_NAME_KEY).catch(() => undefined);
    setState({ loading: false, loggedIn: false, profile: null });
  }, []);

  return <Ctx.Provider value={{ ...state, requestOtp, verifyOtp, reloadProfile, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
