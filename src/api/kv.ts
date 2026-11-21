/**
 * Fast key-value storage. MMKV per §3.1, but MMKV v4 is a Nitro module and is
 * not present in Expo Go, so we resolve it lazily and fall back to an in-memory
 * map.
 *
 * That fallback is a real degradation, not a free one: everything durable on
 * this device lives here - the device id, the library, settings, the sync queue
 * and the onboarding flag - so under it a guest gets a brand new identity and
 * an empty library on every cold start. It exists so Expo Go can open the app
 * at all; it is not a mode to ship, or to test data retention against. Use a
 * development build (see README) for anything that has to persist.
 */

export interface KeyValueStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
  getAllKeys(): string[];
  clearAll(): void;
  readonly isPersistent: boolean;
}

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getString: (key) => map.get(key),
    set: (key, value) => void map.set(key, value),
    delete: (key) => void map.delete(key),
    getAllKeys: () => Array.from(map.keys()),
    clearAll: () => map.clear(),
    isPersistent: false,
  };
}

function createStore(): KeyValueStore {
  try {
    // react-native-mmkv v4 replaced the old `new MMKV({id})` class API with a
    // `createMMKV({id})` factory, and renamed `.delete(key)` to `.remove(key)` -
    // the previous code here was still written against the v2/v3 shape, so
    // `MMKV` destructured to `undefined` and every launch silently fell back
    // to the in-memory store, resetting anything local-only (onboarding,
    // caches) on every cold start.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { createMMKV } = require('react-native-mmkv') as {
      createMMKV: (config: { id: string }) => {
        getString(key: string): string | undefined;
        set(key: string, value: string): void;
        remove(key: string): boolean;
        getAllKeys(): string[];
        clearAll(): void;
      };
    };
    const mmkv = createMMKV({ id: 'cliffhanger' });
    return {
      getString: (key) => mmkv.getString(key),
      set: (key, value) => mmkv.set(key, value),
      delete: (key) => void mmkv.remove(key),
      getAllKeys: () => mmkv.getAllKeys(),
      clearAll: () => mmkv.clearAll(),
      isPersistent: true,
    };
  } catch (error) {
    console.error('[kv] MMKV unavailable, falling back to in-memory store', error);
    return createMemoryStore();
  }
}

let instance: KeyValueStore | null = null;

export function kv(): KeyValueStore {
  if (!instance) instance = createStore();
  return instance;
}

export function readJson<T>(key: string): T | null {
  const raw = kv().getString(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    kv().delete(key);
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    kv().set(key, JSON.stringify(value));
  } catch {
    /* Storage full or serialisation failed - caching is best-effort. */
  }
}
