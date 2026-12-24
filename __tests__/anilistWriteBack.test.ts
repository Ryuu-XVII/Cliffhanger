import { setOnline } from '@/api/http';
import { localStore } from '@/data/localStore';
import { emptyEntry, type LibraryEntry } from '@/data/models';
import * as remote from '@/data/remote';
import { syncNow } from '@/data/sync';
import { clearQueue, enqueue, readQueue } from '@/data/syncQueue';
import { emptyTitleSet } from '@/data/titles';
import { useLibraryStore } from '@/stores/libraryStore';

/**
 * F-23: a linked AniList account is the user's real list, so local edits have
 * to mirror outward. The two properties worth pinning down are that a local
 * edit reaches AniList with the right status mapping, and that an entry which
 * arrived *from* AniList is not immediately echoed back.
 */

const mockSave = jest.fn(async (_input: Record<string, unknown>) => ({ id: 1 }));
const mockDeleteByMediaId = jest.fn(async (_mediaId: number) => true);
let mockLinked = true;

jest.mock('@/api/anilist', () => ({
  hasAniListToken: () => mockLinked,
  saveMediaListEntry: (input: Record<string, unknown>) => mockSave(input),
  deleteMediaListEntryByMediaId: (mediaId: number) => mockDeleteByMediaId(mediaId),
}));

jest.mock('@/data/remote', () => ({
  remoteAvailable: () => true,
  entryVersions: jest.fn(async () => new Map<number, number>()),
  pushEntry: jest.fn(async () => undefined),
  deleteEntry: jest.fn(async () => undefined),
  pushList: jest.fn(async () => undefined),
  deleteList: jest.fn(async () => undefined),
  pushSettings: jest.fn(async () => undefined),
  pushProfile: jest.fn(async () => undefined),
  pullLibrary: jest.fn(async () => ({ entries: [], lists: [], authoritative: true })),
  pullProfile: jest.fn(async () => null),
}));

const UID = 'anilist-writeback-user';

function entryFor(status: LibraryEntry['status']): LibraryEntry {
  return {
    ...emptyEntry(21, {
      title: emptyTitleSet(),
      coverImage: null,
      bannerImage: null,
      totalEpisodes: 12,
      totalChapters: null,
      format: 'TV',
      airingStatus: 'FINISHED',
      genres: [],
      averageScore: null,
    }),
    status,
    progress: 4,
    score: 85,
  };
}

describe('AniList write-back (F-23)', () => {
  beforeEach(() => {
    localStore.clear(UID);
    clearQueue(UID);
    mockSave.mockClear();
    mockDeleteByMediaId.mockClear();
    mockLinked = true;
    setOnline(true);
  });

  it('mirrors a local edit to AniList with the mapped status', async () => {
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, {
      key: 'entry:21',
      type: 'entry.upsert',
      payload: entryFor('ON_HOLD'),
      origin: 'local',
    });

    await syncNow(UID);

    expect(mockSave).toHaveBeenCalledTimes(1);
    // Our ON_HOLD is AniList's PAUSED; the enum names do not line up.
    expect(mockSave.mock.calls[0]?.[0]).toMatchObject({
      mediaId: 21,
      status: 'PAUSED',
      progress: 4,
      score: 85,
    });
    expect(readQueue(UID)).toHaveLength(0);
  });

  it('maps a rewatch to REPEATING rather than passing it through', async () => {
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, { key: 'entry:21', type: 'entry.upsert', payload: entryFor('REWATCHING'), origin: 'local' });

    await syncNow(UID);

    expect(mockSave.mock.calls[0]?.[0]).toMatchObject({ status: 'REPEATING' });
  });

  it('does not echo an entry that came from AniList back to AniList', async () => {
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, {
      key: 'entry:21',
      type: 'entry.upsert',
      payload: entryFor('WATCHING'),
      origin: 'anilist',
    });

    await syncNow(UID);

    expect(mockSave).not.toHaveBeenCalled();
  });

  it('skips the mirror entirely when no AniList account is linked', async () => {
    mockLinked = false;
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, { key: 'entry:21', type: 'entry.upsert', payload: entryFor('WATCHING'), origin: 'local' });

    await syncNow(UID);

    expect(mockSave).not.toHaveBeenCalled();
  });

  it('mirrors a removal', async () => {
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, { key: 'entry:21', type: 'entry.delete', payload: 21, origin: 'local' });

    await syncNow(UID);

    expect(mockDeleteByMediaId).toHaveBeenCalledWith(21);
  });

  it('keeps the backend write when AniList rejects, instead of replaying it forever', async () => {
    mockSave.mockRejectedValue(new Error('rate limited') as never);
    const { enqueue } = require('@/data/syncQueue');
    enqueue(UID, { key: 'entry:21', type: 'entry.upsert', payload: entryFor('WATCHING'), origin: 'local' });

    await syncNow(UID);

    // The op is done: our own backend accepted it, so it must not sit in the
    // queue retrying the backend write just because AniList was unavailable.
    expect(readQueue(UID)).toHaveLength(0);
    mockSave.mockResolvedValue({ id: 1 } as never);
  });
});

describe('library snapshot reconciliation', () => {
  const pushEntry = jest.mocked(remote.pushEntry);
  const pullLibrary = jest.mocked(remote.pullLibrary);

  beforeEach(() => {
    localStore.clear(UID);
    clearQueue(UID);
    pushEntry.mockClear();
    pullLibrary.mockClear();
    mockLinked = false;
    setOnline(true);
  });

  it('applies remote entry and list deletions while keeping existing titles', async () => {
    const list = { id: 'to-watch', name: 'To watch', order: 0, createdAt: 1 };
    const retained = { ...entryFor('WATCHING'), customListIds: [list.id] };
    const removed = { ...entryFor('WATCHING'), anilistId: 22 };
    localStore.writeEntries(UID, { 21: retained, 22: removed });
    localStore.writeLists(UID, [list]);
    pullLibrary.mockResolvedValueOnce({ entries: [retained], lists: [], authoritative: true });

    await syncNow(UID);

    expect(localStore.readEntries(UID)).toEqual({ 21: { ...retained, customListIds: [] } });
    expect(localStore.readLists(UID)).toEqual([]);
  });

  it('merges legacy table reads without discarding cached entries or lists', async () => {
    const list = { id: 'cached-list', name: 'Cached list', order: 0, createdAt: 1 };
    const cached = { ...entryFor('WATCHING'), anilistId: 22, customListIds: [list.id] };
    const remote = entryFor('PLANNING');
    localStore.writeEntries(UID, { 22: cached });
    localStore.writeLists(UID, [list]);
    pullLibrary.mockResolvedValueOnce({ entries: [remote], lists: [], authoritative: false });

    await syncNow(UID);

    expect(localStore.readEntries(UID)).toEqual({ 21: remote, 22: cached });
    expect(localStore.readLists(UID)).toEqual([list]);
  });

  it('automatically uploads a replacement after the earlier operation finishes', async () => {
    const older = { ...entryFor('WATCHING'), updatedAt: 1 };
    const newer = { ...older, updatedAt: 2, progress: 5 };
    let finishUpload!: () => void;
    pushEntry.mockReturnValueOnce(new Promise<void>((resolve) => { finishUpload = resolve; }));
    pullLibrary
      .mockResolvedValueOnce({ entries: [older], lists: [], authoritative: true })
      .mockResolvedValueOnce({ entries: [newer], lists: [], authoritative: true });
    localStore.writeEntries(UID, { 21: older });
    enqueue(UID, { key: 'entry:21', type: 'entry.upsert', payload: older });
    jest.useFakeTimers();
    const library = useLibraryStore.getState();
    try {
      library.hydrate(UID);
      const firstPass = library.sync();
      library.restore(newer, { preserveUpdatedAt: true });

      // The edit's debounce expires while the previous upload is still active.
      await jest.advanceTimersByTimeAsync(1500);
      finishUpload();
      await firstPass;

      expect(readQueue(UID)).toEqual([expect.objectContaining({ payload: newer })]);
      expect(localStore.readEntries(UID)).toEqual({ 21: newer });
      await jest.advanceTimersByTimeAsync(1500);
      expect(pushEntry).toHaveBeenLastCalledWith(UID, newer);
      expect(readQueue(UID)).toEqual([]);
    } finally {
      library.clearSession();
      jest.useRealTimers();
    }
  });

  it('does not resurrect an entry removed while the snapshot is in flight', async () => {
    const entry = entryFor('WATCHING');
    localStore.writeEntries(UID, { 21: entry });
    pullLibrary.mockImplementationOnce(async () => {
      localStore.writeEntries(UID, {});
      enqueue(UID, { key: 'entry:21', type: 'entry.delete', payload: 21 });
      return { entries: [entry], lists: [], authoritative: true };
    });

    await syncNow(UID);

    expect(localStore.readEntries(UID)).toEqual({});
    expect(readQueue(UID)).toEqual([expect.objectContaining({ type: 'entry.delete' })]);
  });
});
