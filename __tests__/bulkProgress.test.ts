import type { AniListMediaLite } from '@/api/anilist/types';
import { localStore } from '@/data/localStore';
import { clearQueue } from '@/data/syncQueue';
import { availableUnits, bulkAction, bulkLabel } from '@/features/progress/nextEpisode';
import { useLibraryStore } from '@/stores/libraryStore';
import { parseIsoDay, toIsoDay } from '@/utils/time';

jest.mock('@/data/sync', () => ({
  syncNow: jest.fn(async () => ({ pushed: 0, pulled: 0, failed: 0, conflicts: [], skipped: 'no-remote' })),
}));

const UID = 'bulk-user';
const store = () => useLibraryStore.getState();
const media = { id: 1, idMal: null, type: 'ANIME', title: { romaji: 'A', english: 'A', native: 'A' }, episodes: 12, status: 'FINISHED', genres: [] } as unknown as AniListMediaLite;

beforeEach(() => {
  localStore.clear(UID);
  clearQueue(UID);
  store().clearSession();
  store().hydrate(UID);
});

describe('finish', () => {
  it('marks an untouched series watched without inventing dates', () => {
    store().add(media, 'PLANNING');
    const { entry, completed } = store().finish(1);
    expect(completed).toBe(true);
    expect(entry).toMatchObject({ status: 'COMPLETED', progress: 12, startedAt: null, completedAt: null });
  });

  it('dates a series that was already under way', () => {
    store().add(media, 'WATCHING');
    store().setProgress(1, 5);
    const { entry } = store().finish(1);
    expect(entry).toMatchObject({ status: 'COMPLETED', progress: 12 });
    expect(entry?.completedAt).not.toBeNull();
  });

  it('counts a finished rewatch', () => {
    store().add(media, 'COMPLETED');
    store().setStatus(1, 'REWATCHING');
    expect(store().finish(1)).toMatchObject({ rewatchCompleted: true, entry: { rewatches: 1 } });
  });

  it('completes a series with no known length, once', () => {
    store().add({ ...media, episodes: null } as AniListMediaLite, 'WATCHING');
    store().setProgress(1, 40);
    expect(store().finish(1).entry).toMatchObject({ status: 'COMPLETED', progress: 40 });
    expect(store().finish(1).entry).toBeNull();
  });
});

it('adding straight to Completed counts every episode', () => {
  expect(store().add(media, 'COMPLETED').progress).toBe(12);
  expect(store().remove(1)).not.toBeNull();
  expect(store().add(media, 'PLANNING').progress).toBe(0);
});

describe('which bulk action is offered', () => {
  it('only counts episodes that exist yet', () => {
    expect(availableUnits({ status: 'FINISHED', total: 12, nextEpisode: null })).toBe(12);
    expect(availableUnits({ status: 'RELEASING', total: 12, nextEpisode: 9 })).toBe(8);
    expect(availableUnits({ status: 'RELEASING', total: 12, nextEpisode: null })).toBeNull();
    expect(availableUnits({ status: 'NOT_YET_RELEASED', total: 12, nextEpisode: 1 })).toBeNull();
  });

  it('finishes ended shows, catches up airing ones, and stays quiet for one episode', () => {
    expect(bulkAction(0, 12, 12)).toEqual({ kind: 'finish' });
    expect(bulkAction(3, 8, 12)).toEqual({ kind: 'catchUp', episode: 8 });
    expect(bulkAction(11, 12, 12)).toBeNull();
    expect(bulkAction(0, null, 12)).toBeNull();
    expect(bulkLabel({ kind: 'catchUp', episode: 8 }, false)).toBe('Catch up to episode 8');
  });
});

describe('typed dates', () => {
  const now = new Date(2026, 11, 24);
  it('round-trips a real day and rejects the rest', () => {
    expect(toIsoDay(parseIsoDay('2024-5-3', now))).toBe('2024-05-03');
    for (const bad of ['2024-02-31', '2027-01-01', '1200-01-01', '31/05/2024', '']) {
      expect(parseIsoDay(bad, now)).toBeNull();
    }
  });
});
