import { useMemo } from 'react';
import { create } from 'zustand';

import type { LibraryEntry, ListStatus, MediaType, TitleLanguage } from '@/data/models';
import { resolveAlternateTitle, resolveTitle } from '@/data/titles';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';

/**
 * F-07 - filter by state, sort by title, score, progress, last updated or
 * airing date, in either layout. The view state is a store rather than screen
 * state so returning to the tab restores what you were looking at.
 */

export type SortKey = 'updated' | 'title' | 'score' | 'progress' | 'airing';

export const SORT_LABELS: Record<SortKey, string> = {
  updated: 'Last updated',
  title: 'Title',
  score: 'Score',
  progress: 'Progress',
  airing: 'Airing date',
};

interface LibraryViewState {
  status: ListStatus;
  sort: SortKey;
  descending: boolean;
  /** null means every entry regardless of custom list membership. */
  listId: string | null;
  genre: string | null;
  /** null means anime and manga together, as the library has always been. */
  mediaType: MediaType | null;
  /** Free-text filter over the titles already held locally. */
  query: string;
  setStatus: (status: ListStatus) => void;
  setSort: (sort: SortKey) => void;
  toggleDirection: () => void;
  setListId: (listId: string | null) => void;
  setGenre: (genre: string | null) => void;
  setMediaType: (mediaType: MediaType | null) => void;
  setQuery: (query: string) => void;
  /** Everything except the status tab, which is the primary navigation. */
  clearFilters: () => void;
}

export const useLibraryViewStore = create<LibraryViewState>((set, get) => ({
  status: 'WATCHING',
  sort: 'updated',
  descending: true,
  listId: null,
  genre: null,
  mediaType: null,
  query: '',
  setStatus: (status) => set({ status }),
  setSort: (sort) =>
    set({
      sort,
      // Sensible default direction per key: A-Z for titles, soonest-first for
      // airing dates, biggest-first for everything else. "Airing date,
      // descending" is not what anyone means by that sort - it buries the
      // episode landing tonight under every title that is not airing at all.
      descending: sort !== 'title' && sort !== 'airing',
    }),
  toggleDirection: () => set({ descending: !get().descending }),
  setListId: (listId) => set({ listId }),
  setGenre: (genre) => set({ genre }),
  setMediaType: (mediaType) => set({ mediaType }),
  setQuery: (query) => set({ query }),
  clearFilters: () => set({ listId: null, genre: null, mediaType: null, query: '' }),
}));

/** True when anything beyond the status tab is narrowing the list. */
export function hasActiveFilters(state: {
  listId: string | null;
  genre: string | null;
  mediaType: MediaType | null;
  query: string;
}): boolean {
  return (
    state.listId !== null ||
    state.genre !== null ||
    state.mediaType !== null ||
    state.query.trim().length > 0
  );
}

export interface LibraryViewOptions {
  status: ListStatus;
  sort: SortKey;
  descending: boolean;
  listId: string | null;
  genre: string | null;
  mediaType: MediaType | null;
  query: string;
}

/**
 * The whole filter-and-sort rule, as a pure function of its inputs.
 *
 * Kept out of the hook so it can be tested directly: the ordering rules here
 * have already shipped wrong once (a descending airing sort led with every
 * title that has no airing date), and that is not a thing a type checker or a
 * render test will catch.
 */
export function selectLibraryView(
  entries: Record<string, LibraryEntry>,
  options: LibraryViewOptions,
  language: TitleLanguage,
  nowSeconds = Date.now() / 1000,
): { entries: LibraryEntry[]; total: number } {
  const { status, sort, descending, listId, genre, mediaType, query } = options;

  /*
   * Searching the library is a local string match, not a network call: the
   * entries are already in memory, and the point is finding something in your
   * own collection without scrolling past a few hundred covers. Alternate
   * titles are matched too, so an English search finds a romaji-titled entry.
   */
  const needle = query.trim().toLowerCase();
  const matches = (entry: LibraryEntry): boolean => {
    if (!needle) return true;
    const primary = resolveTitle(entry.snapshot.title, language).toLowerCase();
    if (primary.includes(needle)) return true;
    const alternate = resolveAlternateTitle(entry.snapshot.title, language);
    return alternate ? alternate.toLowerCase().includes(needle) : false;
  };

  const filtered = Object.values(entries).filter((entry) => {
    if (entry.status !== status) return false;
    if (listId && !entry.customListIds.includes(listId)) return false;
    if (genre && !entry.snapshot.genres.includes(genre)) return false;
    if (mediaType && entry.mediaType !== mediaType) return false;
    return matches(entry);
  });

  /*
   * Direction is applied inside the comparator rather than by reversing the
   * sorted array. Reversing also flips the entries a key has no value for,
   * which is how "sort by airing date" ended up leading with every title that
   * has no airing date at all - they are absent from the ordering, not at one
   * end of it, so they belong last in both directions.
   */
  const direction = descending ? -1 : 1;
  const sorted = filtered.sort((a, b) => {
    const missing = rankMissing(a, b, sort, nowSeconds);
    if (missing !== 0) return missing;
    return compare(a, b, sort, language) * direction;
  });

  return { entries: sorted, total: filtered.length };
}

export function useLibraryView(): {
  entries: LibraryEntry[];
  total: number;
} {
  const entries = useLibraryStore((state) => state.entries);
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const { status, sort, descending, listId, genre, mediaType, query } = useLibraryViewStore();

  return useMemo(
    () =>
      selectLibraryView(
        entries,
        { status, sort, descending, listId, genre, mediaType, query },
        language,
      ),
    [entries, status, sort, descending, listId, genre, mediaType, query, language],
  );
}

/** Entries a sort key cannot rank sink to the bottom whichever way it points. */
function rankMissing(a: LibraryEntry, b: LibraryEntry, sort: SortKey, nowSeconds: number): number {
  if (sort === 'airing') {
    // A broadcast that has been and gone says nothing about the next one.
    const upcoming = ({ snapshot }: LibraryEntry) => ((snapshot.nextAiringAt ?? 0) > nowSeconds ? 0 : 1);
    return upcoming(a) - upcoming(b);
  }
  if (sort === 'score') return blank(a.score) - blank(b.score);
  return 0;
}

function blank(value: number | null | undefined): number {
  return value === null || value === undefined ? 1 : 0;
}

function compare(
  a: LibraryEntry,
  b: LibraryEntry,
  sort: SortKey,
  language: TitleLanguage,
): number {
  // Every case is written ascending; useLibraryView applies the direction.
  switch (sort) {
    case 'title':
      return resolveTitle(a.snapshot.title, language).localeCompare(
        resolveTitle(b.snapshot.title, language),
      );
    case 'score':
      return (a.score ?? 0) - (b.score ?? 0);
    case 'progress':
      return a.progress - b.progress;
    case 'airing': {
      const aTime = a.snapshot.nextAiringAt ?? 0;
      const bTime = b.snapshot.nextAiringAt ?? 0;
      return aTime !== bTime ? aTime - bTime : a.updatedAt - b.updatedAt;
    }
    case 'updated':
    default:
      return a.updatedAt - b.updatedAt;
  }
}
