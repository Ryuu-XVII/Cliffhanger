import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoCrypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { kv } from '@/api/kv';

/**
 * Where the Supabase session lives.
 *
 * It holds a refresh token, which is as good as a password, and AsyncStorage
 * keeps values in a plaintext database. The session is too large for SecureStore
 * on some iOS releases, so it goes in an encrypted MMKV file and only the key
 * goes in the Keychain/Keystore.
 */

interface EncryptedStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): boolean;
}

const KEY_NAME = 'auth.session-key';
/** `<file id>.<32 character key>`: a new key always gets a new file. */
const KEY_FORMAT = /^([a-f0-9]{16})\.([a-f0-9]{32})$/;

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

async function openStore(): Promise<EncryptedStore | null> {
  // Expo Go has no MMKV and the web has no SecureStore; neither is shipped.
  if (Platform.OS === 'web' || !kv().isPersistent) return null;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createMMKV } = require('react-native-mmkv') as {
    createMMKV: (config: { id: string; encryptionKey: string; encryptionType: 'AES-256' }) => EncryptedStore;
  };

  // A failed read throws rather than minting a key, which would sign the user out.
  let saved = KEY_FORMAT.exec((await SecureStore.getItemAsync(KEY_NAME)) ?? '');
  if (!saved) {
    const value = `${hex(ExpoCrypto.getRandomBytes(8))}.${hex(ExpoCrypto.getRandomBytes(16))}`;
    await SecureStore.setItemAsync(KEY_NAME, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    saved = KEY_FORMAT.exec(value);
  }
  if (!saved?.[1] || !saved[2]) throw new Error('Session key could not be created');
  return createMMKV({ id: `session-${saved[1]}`, encryptionKey: saved[2], encryptionType: 'AES-256' });
}

let opening: Promise<EncryptedStore | null> | null = null;

function store(): Promise<EncryptedStore | null> {
  opening ??= openStore().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const secure = await store();
    if (!secure) return AsyncStorage.getItem(key);
    const value = secure.getString(key);
    if (value !== undefined) return value;

    // Move a session saved by an older version, so updating does not sign out.
    const legacy = await AsyncStorage.getItem(key);
    if (legacy === null) return null;
    secure.set(key, legacy);
    await AsyncStorage.removeItem(key);
    return legacy;
  },

  async setItem(key: string, value: string): Promise<void> {
    const secure = await store();
    if (!secure) return AsyncStorage.setItem(key, value);
    secure.set(key, value);
    await AsyncStorage.removeItem(key);
  },

  async removeItem(key: string): Promise<void> {
    const secure = await store();
    secure?.remove(key);
    await AsyncStorage.removeItem(key);
  },
};
