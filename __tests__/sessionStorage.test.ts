const mockPlain = new Map<string, string>();
const mockKeychain = new Map<string, string>();
const mockFiles = new Map<string, Map<string, string>>();
const mockCreate = jest.fn((config: { id: string; encryptionKey?: string }) => {
  const file = mockFiles.get(config.id) ?? new Map<string, string>();
  mockFiles.set(config.id, file);
  return {
    getString: (key: string) => file.get(key),
    set: (key: string, value: string) => void file.set(key, value),
    remove: (key: string) => file.delete(key),
  };
});

jest.mock('react-native-mmkv', () => ({ createMMKV: (config: { id: string }) => mockCreate(config) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockPlain.get(key) ?? null,
  setItem: async (key: string, value: string) => void mockPlain.set(key, value),
  removeItem: async (key: string) => void mockPlain.delete(key),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockKeychain.get(key) ?? null),
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
}));
jest.mock('expo-crypto', () => ({ getRandomBytes: (size: number) => new Uint8Array(size).fill(171) }));

const load = () => {
  jest.resetModules();
  return (require('@/data/sessionStorage') as typeof import('@/data/sessionStorage')).sessionStorage;
};

describe('session storage', () => {
  beforeEach(() => {
    mockPlain.clear();
    mockKeychain.clear();
    mockFiles.clear();
    mockCreate.mockClear();
  });

  it('keeps the session out of plaintext storage and restores it after a restart', async () => {
    await load().setItem('session', 'refresh-token');
    expect(mockPlain.size).toBe(0);
    expect(mockCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({ encryptionType: 'AES-256', encryptionKey: 'ab'.repeat(16) }),
    );
    await expect(load().getItem('session')).resolves.toBe('refresh-token');
  });

  it('moves a session saved by an older version', async () => {
    mockPlain.set('session', 'old');
    await expect(load().getItem('session')).resolves.toBe('old');
    expect(mockPlain.size).toBe(0);
    await expect(load().getItem('session')).resolves.toBe('old');
  });

  it('does not replace the key when the keychain cannot be read', async () => {
    await load().setItem('session', 'kept');
    const storage = load();
    const { getItemAsync } = require('expo-secure-store') as { getItemAsync: jest.Mock };
    getItemAsync.mockRejectedValueOnce(new Error('locked'));
    await expect(storage.getItem('session')).rejects.toThrow('locked');
    await expect(storage.getItem('session')).resolves.toBe('kept');
  });
});
