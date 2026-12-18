import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

/** All secrets live in the Android Keystore-backed SecureStore, never AsyncStorage. */
const K = {
  access: 'cpay.accessToken',
  refresh: 'cpay.refreshToken',
  device: 'cpay.deviceId',
  bioPin: 'cpay.bioPin',
  bioEnabled: 'cpay.bioEnabled',
};

const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function getDeviceId(): Promise<string> {
  let id = await SecureStore.getItemAsync(K.device, opts);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(K.device, id, opts);
  }
  return id;
}

export async function saveTokens(access: string, refresh: string) {
  await SecureStore.setItemAsync(K.access, access, opts);
  await SecureStore.setItemAsync(K.refresh, refresh, opts);
}

export async function getTokens() {
  const [access, refresh] = await Promise.all([SecureStore.getItemAsync(K.access, opts), SecureStore.getItemAsync(K.refresh, opts)]);
  return { access, refresh };
}

export async function clearTokens() {
  await SecureStore.deleteItemAsync(K.access, opts);
  await SecureStore.deleteItemAsync(K.refresh, opts);
}

/**
 * Biometric unlock: the PIN is stored encrypted with a key that the OS only releases after a
 * successful fingerprint/face check (requireAuthentication). The server still verifies the PIN.
 */
export async function enableBiometricPin(pin: string) {
  await SecureStore.setItemAsync(K.bioPin, pin, {
    ...opts,
    requireAuthentication: true,
    authenticationPrompt: 'Confirm to enable fingerprint payments',
  });
  await SecureStore.setItemAsync(K.bioEnabled, '1', opts);
}

export async function disableBiometricPin() {
  await SecureStore.deleteItemAsync(K.bioPin, { ...opts, requireAuthentication: true }).catch(() => undefined);
  await SecureStore.deleteItemAsync(K.bioEnabled, opts);
}

export async function isBiometricEnabled() {
  return (await SecureStore.getItemAsync(K.bioEnabled, opts)) === '1';
}

/** Prompts for fingerprint/face; returns the PIN or null if cancelled/failed. */
export async function getPinWithBiometric(): Promise<string | null> {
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
