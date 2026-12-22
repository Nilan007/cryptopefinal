import AsyncStorage from '@react-native-async-storage/async-storage';

const SOUND_KEY = 'cpay_sound_effects_enabled_v1';

export async function getSoundEffectsEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(SOUND_KEY);
    if (raw === null) return true; // enabled by default
    return raw === 'true';
  } catch {
    return true;
  }
}

export async function setSoundEffectsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(SOUND_KEY, enabled ? 'true' : 'false').catch(() => undefined);
}
