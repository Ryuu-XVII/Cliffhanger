import { localStore } from '@/data/localStore';
import { emptyEntry, type LibraryEntry } from '@/data/models';
import * as remote from '@/data/remote';
import { syncNow } from '@/data/sync';
import { clearQueue, enqueue, markFailed, MAX_SYNC_ATTEMPTS, readQueue } from '@/data/syncQueue';
import { useLibraryStore } from '@/stores/libraryStore';

jest.mock('@/api/anilist', () => ({ hasAniListToken: () => false }));
jest.mock('@/data/remote', () => ({
  remoteAvailable: () => true,
  entryVersions: jest.fn(async () => new Map()),
  pushEntry: jest.fn(async () => undefined),
  pushSettings: jest.fn(async () => undefined),
  pullLibrary: jest.fn(async () => ({ entries: [], lists: [], authoritative: false })),
  pullProfile: jest.fn(async () => null),
}));

const UID = 'account';
const mocked = jest.mocked(remote);
const entry = (progress: number, updatedAt: number): LibraryEntry => ({
  ...emptyEntry(1, {
    title: { romaji: 'A', english: 'A', native: null }, coverImage: null, bannerImage: null,
    totalEpisodes: 12, format: 'TV', airingStatus: null, genres: [], averageScore: null,
  }),
  progress, updatedAt,
});
const pull = (...entries: LibraryEntry[]) =>
  mocked.pullLibrary.mockResolvedValueOnce({ entries, lists: [], authoritative: false });
const queueEntry = (value: LibraryEntry) => enqueue(UID, { key: 'entry:1', type: 'entry.upsert', payload: value });

beforeEach(() => {
  jest.clearAllMocks();
  localStore.clear(UID);
  clearQueue(UID);
  useLibraryStore.getState().clearSession();
});

it('lets a later edit from another device beat an older offline one', async () => {
  localStore.writeEntries(UID, { 1: entry(3, 100) });
  queueEntry(entry(3, 100));
  mocked.entryVersions.mockResolvedValueOnce(new Map([[1, 200]]));
  pull(entry(8, 200));
  const result = await syncNow(UID);
  expect(mocked.pushEntry).not.toHaveBeenCalled();
  expect(localStore.readEntries(UID)['1']?.progress).toBe(8);
  expect(result.conflicts).toHaveLength(1);
});

it('uploads an edit that is the newest', async () => {
  queueEntry(entry(9, 300));
  mocked.entryVersions.mockResolvedValueOnce(new Map([[1, 200]]));
  pull(entry(9, 300));
  await syncNow(UID);
  expect(mocked.pushEntry).toHaveBeenCalledTimes(1);
  expect(readQueue(UID)).toHaveLength(0);
});

it('does not call an ordinary update from another device a conflict', async () => {
  localStore.writeEntries(UID, { 1: entry(3, 100) });
  pull(entry(4, 200));
  const result = await syncNow(UID);
  expect(result).toMatchObject({ pulled: 1, conflicts: [] });
});

it('never gives up on an edit because the connection dropped', async () => {
  queueEntry(entry(9, 300));
  mocked.pushEntry.mockRejectedValueOnce(new Error('TypeError: Network request failed'));
  await expect(syncNow(UID)).rejects.toThrow();
  expect(readQueue(UID)[0]?.attempts).toBe(0);
});

it('sends edits that were given up on when asked to sync now, and does not reject', async () => {
  queueEntry(entry(9, 300));
  for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt += 1) markFailed(UID, readQueue(UID)[0]!, 'boom');
  useLibraryStore.getState().hydrate(UID);
  await useLibraryStore.getState().sync();
  expect(useLibraryStore.getState().pending).toBe(1);
  await useLibraryStore.getState().sync({ retry: true });
  expect(useLibraryStore.getState().pending).toBe(0);

  mocked.pullLibrary.mockRejectedValueOnce(new Error('down'));
  await expect(useLibraryStore.getState().sync()).resolves.toBeUndefined();
  expect(useLibraryStore.getState().syncing).toBe(false);
});

it('stamps an edit after the copy it replaces, even when this clock is behind', () => {
  useLibraryStore.getState().hydrate(UID);
  const ahead = Date.now() + 60_000;
  useLibraryStore.getState().restore(entry(1, ahead), { preserveUpdatedAt: true });
  useLibraryStore.getState().increment(1);
  expect(useLibraryStore.getState().entries['1']?.updatedAt).toBe(ahead + 1);
});
