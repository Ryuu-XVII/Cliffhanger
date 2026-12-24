import {
  hasActiveFilters,
  selectLibraryView,
  type LibraryViewOptions,
} from '@/features/library/hooks/useLibraryView';
import type { LibraryEntry } from '@/data/models';

jest.mock('@/data/sync', () => ({ syncNow: jest.fn() }));

/**
 * The library's filter and sort rules. Worth testing directly because the
 * ordering has already shipped wrong once: "airing date, descending" led with
 * every title that has no airing date at all, since reversing a sorted array
 * also reverses the entries the key cannot rank.
 */

function entry(overrides: Partial<LibraryEntry> & { anilistId: number }): LibraryEntry {
  return {
    malId: null,
    mediaType: 'ANIME',
    status: 'WATCHING',
    progress: 0,
    score: null,
    rewatches: 0,
    notes: '',
    startedAt: null,
    completedAt: null,
    updatedAt: 0,
    customListIds: [],
    notify: null,
    private: false,
    ...overrides,
    snapshot: {
      title: { romaji: 'Placeholder', english: null, native: null },
      coverImage: null,
      bannerImage: null,
      totalEpisodes: 12,
      format: 'TV',
      airingStatus: 'RELEASING',
      genres: [],
      averageScore: null,
      ...(overrides.snapshot ?? {}),
    },
  };
}

function library(...items: LibraryEntry[]): Record<string, LibraryEntry> {
  return Object.fromEntries(items.map((item) => [String(item.anilistId), item]));
}

const base: LibraryViewOptions = {
  status: 'WATCHING',
  sort: 'updated',
  descending: true,
  listId: null,
  genre: null,
  mediaType: null,
  query: '',
};

function ids(entries: LibraryEntry[]): number[] {
  return entries.map((item) => item.anilistId);
}

describe('airing date ordering', () => {
  const soon = entry({ anilistId: 1, snapshot: { nextAiringAt: 100 } as never });
  const later = entry({ anilistId: 2, snapshot: { nextAiringAt: 900 } as never });
  const never = entry({ anilistId: 3 });

  it('leads with the next episode, not with titles that are not airing', () => {
    const view = selectLibraryView(library(soon, later, never), { ...base, sort: 'airing', descending: false }, 'english', 50);
    expect(ids(view.entries)).toEqual([1, 2, 3]);
  });

  it('keeps unrankable entries last when the direction flips', () => {
    const view = selectLibraryView(library(soon, later, never), { ...base, sort: 'airing', descending: true }, 'english', 50);
    expect(ids(view.entries)).toEqual([2, 1, 3]);
  });

  it('puts a broadcast that has already gone with the ones that have none', () => {
    const view = selectLibraryView(library(soon, later, never), { ...base, sort: 'airing', descending: false }, 'english', 500);
    expect(ids(view.entries)[0]).toBe(2);
  });

  it('does the same for unscored entries on a score sort', () => {
    const scored = entry({ anilistId: 4, score: 80 });
    const unscored = entry({ anilistId: 5, score: null });
    const ascending = selectLibraryView(library(scored, unscored), { ...base, sort: 'score', descending: false }, 'english');
    const descending = selectLibraryView(library(scored, unscored), { ...base, sort: 'score', descending: true }, 'english');

    expect(ids(ascending.entries)).toEqual([4, 5]);
    expect(ids(descending.entries)).toEqual([4, 5]);
  });
});

describe('finding a title in your own library', () => {
  const chainsaw = entry({
    anilistId: 1,
    snapshot: { title: { romaji: 'Chainsaw Man', english: 'Chainsaw Man', native: null } } as never,
  });
  const frieren = entry({
    anilistId: 2,
    snapshot: {
      title: { romaji: 'Sousou no Frieren', english: 'Frieren: Beyond Journeys End', native: null },
    } as never,
  });

  it('matches part of a title, case-insensitively', () => {
    const view = selectLibraryView(library(chainsaw, frieren), { ...base, query: 'chain' }, 'english');
    expect(ids(view.entries)).toEqual([1]);
  });

  it('matches the alternate title too, so a romaji search finds an English entry', () => {
    // Displayed in English; searched for by its romaji name.
    const view = selectLibraryView(library(chainsaw, frieren), { ...base, query: 'sousou' }, 'english');
    expect(ids(view.entries)).toEqual([2]);
  });

  it('reports a total that reflects the filter, not the whole tab', () => {
    const view = selectLibraryView(library(chainsaw, frieren), { ...base, query: 'chain' }, 'english');
    expect(view.total).toBe(1);
  });

  it('ignores surrounding whitespace rather than matching nothing', () => {
    const view = selectLibraryView(library(chainsaw, frieren), { ...base, query: '   ' }, 'english');
    expect(view.entries).toHaveLength(2);
  });
});

describe('media type filter', () => {
  const anime = entry({ anilistId: 1 });
  const manga = entry({ anilistId: 2, mediaType: 'MANGA' });

  it('separates manga from anime, which share the same status tabs', () => {
    const onlyManga = selectLibraryView(library(anime, manga), { ...base, mediaType: 'MANGA' }, 'english');
    const onlyAnime = selectLibraryView(library(anime, manga), { ...base, mediaType: 'ANIME' }, 'english');

    expect(ids(onlyManga.entries)).toEqual([2]);
    expect(ids(onlyAnime.entries)).toEqual([1]);
  });

  it('shows both when no type is chosen', () => {
    const view = selectLibraryView(library(anime, manga), base, 'english');
    expect(view.entries).toHaveLength(2);
  });
});

describe('hasActiveFilters', () => {
  it('is false for an untouched view', () => {
    expect(hasActiveFilters(base)).toBe(false);
  });

  it('is true for anything that narrows the list', () => {
    expect(hasActiveFilters({ ...base, query: 'a' })).toBe(true);
    expect(hasActiveFilters({ ...base, mediaType: 'MANGA' })).toBe(true);
    expect(hasActiveFilters({ ...base, genre: 'Action' })).toBe(true);
    expect(hasActiveFilters({ ...base, listId: 'list-1' })).toBe(true);
  });

  it('does not count whitespace as a search', () => {
    expect(hasActiveFilters({ ...base, query: '  ' })).toBe(false);
  });
});
