import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

/** On Android/iOS secrets live in Keystore-backed SecureStore; on Web they use browser localStorage. */
const K = {
  access: 'cpay.accessToken',
  refresh: 'cpay.refreshToken',
  device: 'cpay.deviceId',
  bioPin: 'cpay.bioPin',
  bioEnabled: 'cpay.bioEnabled',
};

const isWeb = Platform.OS === 'web';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function getItem(key: string): Promise<string | null> {
  if (isWeb) {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key, opts);
}

async function setItem(key: string, value: string): Promise<void> {
  if (isWeb) {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
    return;
  }
  await SecureStore.setItemAsync(key, value, opts);
}

async function deleteItem(key: string): Promise<void> {
  if (isWeb) {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    return;
  }
  await SecureStore.deleteItemAsync(key, opts);
}

export async function getDeviceId(): Promise<string> {
  let id = await getItem(K.device);
  if (!id) {
    id =
      isWeb && typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Crypto.randomUUID();
    await setItem(K.device, id);
  }
  return id;
}

export async function saveTokens(access: string, refresh: string) {
  await setItem(K.access, access);
  await setItem(K.refresh, refresh);
}

export async function getTokens() {
  const [access, refresh] = await Promise.all([getItem(K.access), getItem(K.refresh)]);
  return { access, refresh };
}

export async function clearTokens() {
  await deleteItem(K.access);
  await deleteItem(K.refresh);
}

/**
 * Biometric unlock: on Android/iOS PIN is stored in Keystore with requireAuthentication.
 * On Web, biometric storage is not used (server still verifies PIN directly).
 */
export async function enableBiometricPin(pin: string) {
  if (isWeb) return;
  await SecureStore.setItemAsync(K.bioPin, pin, {
    ...opts,
    requireAuthentication: true,
    authenticationPrompt: 'Confirm to enable fingerprint payments',
  });
  await SecureStore.setItemAsync(K.bioEnabled, '1', opts);
}

export async function disableBiometricPin() {
  if (isWeb) return;
  await SecureStore.deleteItemAsync(K.bioPin, { ...opts, requireAuthentication: true }).catch(() => undefined);
  await SecureStore.deleteItemAsync(K.bioEnabled, opts);
}

export async function isBiometricEnabled() {
  if (isWeb) return false;
  return (await SecureStore.getItemAsync(K.bioEnabled, opts)) === '1';
}

export async function getPinWithBiometric(): Promise<string | null> {
  if (isWeb) return null;
  try {
    return await SecureStore.getItemAsync(K.bioPin, {
      ...opts,
      requireAuthentication: true,
      authenticationPrompt: 'Confirm payment',
    });
  } catch {
    return null;
  }
}
