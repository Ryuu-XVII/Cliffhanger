import { kv } from '@/api/kv';
import { cacheClear, withCache } from '@/api/cache';
import { isGuestUid } from '@/data/localStore';
import { enqueueMany, pendingCount, readQueue, clearQueue } from '@/data/syncQueue';
import { importFromJson, buildJsonExport } from '@/features/data/importExport';
import { useLibraryStore } from '@/stores/libraryStore';
import type { LibraryEntry } from '@/data/models';

jest.mock('@/data/sync', () => ({ syncNow: jest.fn(async () => ({})) }));
// data/auth reaches Supabase, which reaches AsyncStorage's native module.
jest.mock('@/data/supabase', () => ({ supabase: { auth: {} }, supabaseConfigured: false }));
jest.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: '/tmp' } }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => false, shareAsync: async () => undefined }));

/**
 * Each block here pins one bug that shipped. They are behavioural rather than
 * structural because every one of them typechecked cleanly and passed the
 * existing suite while still being wrong at runtime.
 */

function makeEntry(overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    anilistId: 21,
    malId: 21,
    mediaType: 'ANIME',
    status: 'WATCHING',
    progress: 3,
    score: null,
    rewatches: 0,
    notes: '',
    startedAt: null,
    completedAt: null,
    updatedAt: 1_000,
    customListIds: [],
    notify: null,
    private: false,
    snapshot: {
      title: { romaji: 'One Piece', english: 'One Piece', native: null },
      coverImage: null,
      bannerImage: null,
      totalEpisodes: null,
      format: 'TV',
      airingStatus: 'RELEASING',
      genres: ['Action'],
      averageScore: null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  kv().clearAll();
  useLibraryStore.setState({ uid: null, entries: {}, lists: [], pending: 0 });
});

describe('guest writes are never queued', () => {
  it('treats a device-local uid as a guest', () => {
    expect(isGuestUid('local-abc123')).toBe(true);
    expect(isGuestUid(null)).toBe(true);
    expect(isGuestUid('9f1c3f2e-0000-4000-8000-000000000000')).toBe(false);
  });

  /*
   * The queue only ever drains for a real account, so queueing a guest's edits
   * produced a "N changes waiting to sync" badge that could never clear and a
   * "Sync now" button that did nothing.
   */
  it('leaves the pending count at zero for a guest', () => {
    useLibraryStore.getState().hydrate('local-guest');
    useLibraryStore.getState().restore(makeEntry());

    expect(useLibraryStore.getState().entries['21']).toBeDefined();
    expect(useLibraryStore.getState().pending).toBe(0);
    expect(pendingCount('local-guest')).toBe(0);
  });

  it('queues for a real account', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restore(makeEntry());
    expect(useLibraryStore.getState().pending).toBe(1);
  });

  /*
   * The other half of the same bargain: because a guest's edits were never
   * queued, signing in has to queue the whole migrated library or it exists
   * only on that device and is lost on reinstall.
   */
  it('queueFullResync enqueues every entry and list after sign-in', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.setState({
      entries: { '21': makeEntry(), '42': makeEntry({ anilistId: 42 }) },
      lists: [{ id: 'list-1', name: 'Comfort', order: 0, createdAt: 1 }],
    });

    useLibraryStore.getState().queueFullResync();

    const keys = readQueue('account-uid').map((op) => op.key).sort();
    expect(keys).toEqual(['entry:21', 'entry:42', 'list:list-1']);
  });
});

describe('sync queue coalescing', () => {
  it('keeps one op per key when a batch is enqueued', () => {
    clearQueue('u');
    enqueueMany('u', [
      { key: 'entry:1', type: 'entry.upsert', payload: { v: 1 } },
      { key: 'entry:2', type: 'entry.upsert', payload: { v: 1 } },
    ]);
    enqueueMany('u', [{ key: 'entry:1', type: 'entry.upsert', payload: { v: 2 } }]);

    const queue = readQueue('u');
    expect(queue).toHaveLength(2);
    expect(queue.find((op) => op.key === 'entry:1')?.payload).toEqual({ v: 2 });
  });
});

describe('restore preserves an imported timestamp', () => {
  /*
   * The AniList import sets updatedAt to AniList's own edit time so the
   * last-write-wins comparison works. Re-stamping it with the import time made
   * every row look locally newer, so the *next* import skipped all of them.
   */
  it('does not re-stamp updatedAt when asked to preserve it', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore
      .getState()
      .restoreMany([makeEntry({ updatedAt: 12_345 })], { origin: 'anilist', preserveUpdatedAt: true });

    expect(useLibraryStore.getState().entries['21']?.updatedAt).toBe(12_345);
  });

  it('still stamps a plain restore, so undo does not resurrect a stale edit', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restore(makeEntry({ updatedAt: 12_345 }));

    expect(useLibraryStore.getState().entries['21']?.updatedAt).toBeGreaterThan(12_345);
  });
});

describe('snapshot refresh', () => {
  /*
   * A snapshot was captured once at add time and never updated, so a series
   * added while airing kept totalEpisodes: null forever - which disables
   * auto-complete and the progress bar for it permanently.
   */
  it('merges a partial patch without blanking richer fields', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restore(makeEntry());

    useLibraryStore.getState().refreshSnapshot(21, { totalEpisodes: 24, nextAiringAt: 999 });

    const snapshot = useLibraryStore.getState().entries['21']?.snapshot;
    expect(snapshot?.totalEpisodes).toBe(24);
    expect(snapshot?.nextAiringAt).toBe(999);
    expect(snapshot?.genres).toEqual(['Action']);
  });

  it('does not queue a sync op, because metadata is not a user edit', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restore(makeEntry());
    const before = useLibraryStore.getState().pending;

    useLibraryStore.getState().refreshSnapshot(21, { totalEpisodes: 24 });

    expect(useLibraryStore.getState().pending).toBe(before);
  });
});

describe('learning the episode count after logging', () => {
  const learn = (over: Partial<LibraryEntry>, total = 12) => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restore(makeEntry(over));
    useLibraryStore.getState().refreshSnapshot(21, { totalEpisodes: total });
    return { entry: useLibraryStore.getState().entries['21'] };
  };

  it('brings 24 logged of a 12 episode show back to 12 and completes it', () => {
    const { entry } = learn({ progress: 24 });
    expect(entry).toMatchObject({ progress: 12, status: 'COMPLETED', snapshot: { totalEpisodes: 12 } });
    expect(entry?.completedAt).not.toBeNull();
    useLibraryStore.getState().increment(21, 5);
    expect(useLibraryStore.getState().entries['21']?.progress).toBe(12);
  });

  it('repairs a count that is already past a known total', () => {
    const known = { ...makeEntry().snapshot, totalEpisodes: 12 };
    expect(learn({ progress: 24, snapshot: known }).entry?.progress).toBe(12);
  });

  it('completes a show logged exactly to the end, and counts a rewatch', () => {
    expect(learn({ progress: 12 }).entry?.status).toBe('COMPLETED');
    expect(learn({ progress: 12, status: 'REWATCHING' }).entry).toMatchObject({ status: 'COMPLETED', rewatches: 1 });
  });

  it('leaves everything else alone', () => {
    expect(learn({ progress: 5 }).entry).toMatchObject({ progress: 5, status: 'WATCHING' });
    expect(learn({ progress: 24, status: 'DROPPED' }).entry).toMatchObject({ progress: 12, status: 'DROPPED' });
    expect(learn({ progress: 24, mediaType: 'MANGA' }).entry?.progress).toBe(24);
    const known = { ...makeEntry().snapshot, totalEpisodes: 12 };
    expect(learn({ progress: 12, snapshot: known }).entry?.status).toBe('WATCHING');
  });
});

describe('withCache lets the fetcher choose a tier', () => {
  /*
   * getMedia used to re-stamp the key from inside the fetcher, which withCache
   * then overwrote - so the 30-day tier for finished series never applied.
   */
  it('applies a TTL derived from the fetched value', async () => {
    cacheClear();
    await withCache<{ status: string }>(
      'tier-test',
      (data) => (data.status === 'FINISHED' ? 60_000 : 1),
      async () => ({ status: 'FINISHED' }),
    );

    const raw = kv().getString('cache:tier-test');
    const envelope = JSON.parse(raw ?? '{}') as { expiresAt: number; fetchedAt: number };
    expect(envelope.expiresAt - envelope.fetchedAt).toBe(60_000);
  });
});

describe('JSON export round-trips (F-20/F-21)', () => {
  it('reads back an export it produced', () => {
    useLibraryStore.getState().hydrate('account-uid');
    const exported = buildJsonExport([makeEntry({ progress: 7, notes: 'keep me' })]);

    const result = importFromJson(exported);

    expect(result.added).toBe(1);
    expect(useLibraryStore.getState().entries['21']?.progress).toBe(7);
    expect(useLibraryStore.getState().entries['21']?.notes).toBe('keep me');
  });

  it('keeps a newer local edit rather than overwriting it', () => {
    useLibraryStore.getState().hydrate('account-uid');
    useLibraryStore.getState().restoreMany([makeEntry({ progress: 20, updatedAt: 9_000 })], {
      preserveUpdatedAt: true,
    });

    const result = importFromJson(buildJsonExport([makeEntry({ progress: 2, updatedAt: 1_000 })]));

    expect(result.skipped).toBe(1);
    expect(useLibraryStore.getState().entries['21']?.progress).toBe(20);
  });

  it('rejects a file that is not a Cliffhanger export', () => {
    expect(() => importFromJson('{"format":"something-else"}')).toThrow(/not a Cliffhanger export/);
    expect(() => importFromJson('not json at all')).toThrow(/not valid JSON/);
  });

  it('skips a row with no usable AniList id instead of writing a broken entry', () => {
    useLibraryStore.getState().hydrate('account-uid');
    const payload = JSON.stringify({
      format: 'cliffhanger-library',
      version: 1,
      entries: [{ progress: 3 }],
    });

    expect(importFromJson(payload).skipped).toBe(1);
    expect(Object.keys(useLibraryStore.getState().entries)).toHaveLength(0);
  });
});
