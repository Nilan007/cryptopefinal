import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

const KEY = 'cpay_contact_prefs_v2';

export interface ContactPref {
  nickname?: string;
  walletTag?: string;
  hidden?: boolean;
}

export type ContactPrefMap = Record<string, ContactPref>;

export function contactKeyForUser(userId: string): string {
  return `u:${userId}`;
}

export function contactKeyForAddress(address: string): string {
  return `a:${address.trim().toLowerCase()}`;
}

/** Reads local cache and permanently syncs with Supabase `/v1/contacts/prefs`. */
export async function getContactPrefs(): Promise<ContactPrefMap> {
  let local: ContactPrefMap = {};
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) local = JSON.parse(raw) as ContactPrefMap;
  } catch {
    local = {};
  }
  try {
    const remote = await api.get<{ prefs: ContactPrefMap }>('/v1/contacts/prefs');
    const merged: ContactPrefMap = { ...local, ...(remote.prefs ?? {}) };
    await AsyncStorage.setItem(KEY, JSON.stringify(merged)).catch(() => undefined);
    return merged;
  } catch {
    return local;
  }
}

/** Saves locally AND permanently to Supabase so nicknames & wallet tags never disappear. */
export async function setContactPref(key: string, patch: Partial<ContactPref>): Promise<ContactPrefMap> {
  let cur: ContactPrefMap = {};
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) cur = JSON.parse(raw) as ContactPrefMap;
  } catch {
    cur = {};
  }
  const mergedEntry: ContactPref = { ...(cur[key] ?? {}), ...patch };
  const next: ContactPrefMap = { ...cur, [key]: mergedEntry };
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);

  // Permanent database sync (non-blocking if offline, persists across logins & devices)
  await api
    .patch('/v1/contacts/prefs', {
      contactKey: key,
      nickname: patch.nickname !== undefined ? (patch.nickname || null) : undefined,
      walletTag: patch.walletTag !== undefined ? (patch.walletTag || null) : undefined,
      hidden: patch.hidden,
    })
    .catch(() => undefined);

  return next;
}
