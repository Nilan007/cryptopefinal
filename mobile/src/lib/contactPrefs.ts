import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'cpay_contact_prefs_v1';

export interface ContactPref {
  nickname?: string;
  hidden?: boolean;
}

export type ContactPrefMap = Record<string, ContactPref>;

export function contactKeyForUser(userId: string): string {
  return `u:${userId}`;
}

export function contactKeyForAddress(address: string): string {
  return `a:${address.trim().toLowerCase()}`;
}

export async function getContactPrefs(): Promise<ContactPrefMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ContactPrefMap;
  } catch {
    return {};
  }
}

export async function setContactPref(key: string, patch: Partial<ContactPref>): Promise<ContactPrefMap> {
  const cur = await getContactPrefs();
  const next: ContactPrefMap = {
    ...cur,
    [key]: { ...(cur[key] ?? {}), ...patch },
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
