import { kv } from '@/api/kv';
import { localStore } from '@/data/localStore';
import { emptyEntry, type LibraryEntry } from '@/data/models';
import { readQueue } from '@/data/syncQueue';
import { useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';

/** Who the app thinks you are, and whose library it shows for it. */

type Listener = (event: string, session: { user: { id: string } } | null) => void;
let mockListener: Listener = () => undefined;
let mockStored: { id: string } | null = null;

jest.mock('@/data/sync', () => ({ syncNow: jest.fn(async () => ({ conflicts: [] })) }));
jest.mock('@/data/auth', () => ({ readAniListToken: async () => null, clearAniListToken: jest.fn(async () => undefined) }));
jest.mock('@/data/supabase', () => ({
  supabaseConfigured: true,
  storedUser: async () => mockStored,
  supabase: {
    auth: {
      onAuthStateChange: (listener: Listener) => {
        mockListener = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  },
}));

const settle = () => new Promise((resolve) => setImmediate(resolve));
const entry = (id: number): LibraryEntry => emptyEntry(id, {
  title: { romaji: 'A', english: 'A', native: null }, coverImage: null, bannerImage: null,
  totalEpisodes: 12, format: 'TV', airingStatus: null, genres: [], averageScore: null,
});
const ids = () => Object.keys(useLibraryStore.getState().entries);

beforeEach(() => {
  kv().clearAll();
  mockStored = null;
  useAuthStore.setState({ ready: false, uid: null, user: null, isAnonymous: true });
  useLibraryStore.getState().clearSession();
  useAuthStore.getState().initialise();
});

it('keeps the account library when the app opens offline with an expired token', async () => {
  localStore.writeEntries('account', { 1: entry(1) });
  mockStored = { id: 'account' };
  mockListener('INITIAL_SESSION', null);
  await settle();
  expect(useAuthStore.getState()).toMatchObject({ ready: true, uid: 'account', isAnonymous: false });
  expect(ids()).toEqual(['1']);
});

it('opens the saved account without waiting for the server', async () => {
  mockStored = { id: 'account' };
  useAuthStore.getState().initialise();
  await settle();
  expect(useAuthStore.getState()).toMatchObject({ ready: true, uid: 'account' });
  mockListener('SIGNED_OUT', null);
  expect(useAuthStore.getState().isAnonymous).toBe(true);
});

it('starts as a guest when nobody is signed in, and after signing out', async () => {
  mockListener('INITIAL_SESSION', null);
  await settle();
  expect(useAuthStore.getState()).toMatchObject({ ready: true, isAnonymous: true });
  mockListener('SIGNED_IN', { user: { id: 'account' } });
  mockListener('SIGNED_OUT', null);
  expect(useAuthStore.getState().uid).toMatch(/^local-/);
});

it('hands the guest library over once, so a deleted title stays deleted', async () => {
  mockListener('INITIAL_SESSION', null);
  await settle();
  useLibraryStore.getState().restore(entry(1));
  mockListener('SIGNED_IN', { user: { id: 'account' } });
  expect(ids()).toEqual(['1']);

  useLibraryStore.getState().remove(1);
  mockListener('SIGNED_OUT', null);
  expect(ids()).toEqual([]);
  mockListener('SIGNED_IN', { user: { id: 'account' } });
  expect(ids()).toEqual([]);
});

it('keeps saving after everything has been deleted', async () => {
  mockListener('INITIAL_SESSION', null);
  await settle();
  const old = useAuthStore.getState().uid as string;
  localStore.clear(old);
  kv().clearAll();
  useLibraryStore.getState().clearSession();
  useAuthStore.getState().startFresh();

  const uid = useAuthStore.getState().uid as string;
  expect(uid).not.toBe(old);
  useLibraryStore.getState().restore(entry(2));
  expect(Object.keys(localStore.readEntries(uid))).toEqual(['2']);
});

it('does not reset or upload a new sign-in\'s settings, but still corrects old saved ones', async () => {
  mockListener('INITIAL_SESSION', null);
  await settle();
  useSettingsStore.getState().update({ notificationsEnabled: true, notifyOnAiringDefault: true, titleLanguage: 'romaji' });
  mockListener('SIGNED_IN', { user: { id: 'account' } });
  expect(useSettingsStore.getState().settings).toMatchObject({ notificationsEnabled: true, titleLanguage: 'romaji' });
  expect(readQueue('account').some((op) => op.type === 'settings.update')).toBe(false);

  localStore.writeSettings('older', { ...useSettingsStore.getState().settings });
  mockListener('SIGNED_IN', { user: { id: 'older' } });
  expect(useSettingsStore.getState().settings).toMatchObject({ notificationsEnabled: false, titleLanguage: 'english' });
});
