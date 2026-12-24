import { useMemo } from 'react';

import type { AiringScheduleItem } from '@/api/anilist';
import { useAiringWindow } from '@/api/hooks';
import type { LibraryEntry } from '@/data/models';
import { totalUnits, unitNoun, unitNounCapitalised } from '@/stores/libraryStore';
import { airingDayLabel } from '@/utils/time';

/** §12 caps how much we ask the airing API; a week is what Home's calendar shows. */
const AIRING_WINDOW_HOURS = 24 * 7;

export interface UpcomingEpisode {
  episode: number;
  /** Unix seconds. */
  airingAt: number;
}

export type NextEpisodeState =
  /** Everything is logged. */
  | { kind: 'done' }
  /** There is something to watch and log now. */
  | { kind: 'ready'; episode: number }
  /** Caught up: the next episode has not aired. */
  | { kind: 'waiting'; episode: number; airingAt: number };

/**
 * Whether the episode after `progress` can be watched yet.
 *
 * `upcoming` is the next broadcast within the week, when there is one. Without
 * it the answer is "ready": the app would rather offer a button that is early
 * than hide one from somebody holding the episode.
 */
export function nextEpisodeState(
  entry: LibraryEntry,
  upcoming: UpcomingEpisode | undefined,
  nowSeconds: number,
): NextEpisodeState {
  const total = totalUnits(entry);
  if (total !== null && entry.progress >= total) return { kind: 'done' };
  const episode = entry.progress + 1;
  if (upcoming && upcoming.airingAt > nowSeconds && upcoming.episode <= episode) {
    return { kind: 'waiting', episode: upcoming.episode, airingAt: upcoming.airingAt };
  }
  return { kind: 'ready', episode };
}

/** "tonight", "today", "tomorrow", "on Sunday" or "on 9 Jan". */
export function airsWhen(airingAt: number, now: Date): string {
  const day = airingDayLabel(airingAt, now);
  if (day === 'Today') return new Date(airingAt * 1000).getHours() >= 17 ? 'tonight' : 'today';
  if (day === 'Tomorrow') return 'tomorrow';
  return `on ${day}`;
}

/** The line under a series title in Home and Library lists. */
export function nextEpisodeLine(entry: LibraryEntry, state: NextEpisodeState, now: Date): string {
  if (state.kind === 'waiting') {
    return `Episode ${state.episode} airs ${airsWhen(state.airingAt, now)}`;
  }
  const total = totalUnits(entry);
  const verb = entry.mediaType === 'MANGA' ? 'read' : 'watched';
  if (total !== null) return `${entry.progress} of ${total} ${verb}`;
  return `${entry.progress} ${unitNoun(entry, entry.progress !== 1)} ${verb}`;
}

/** Home says what is next rather than how far in you are. */
export function homeEpisodeLine(entry: LibraryEntry, state: NextEpisodeState, now: Date): string {
  if (state.kind === 'ready') return `${unitNounCapitalised(entry)} ${state.episode} is out`;
  return nextEpisodeLine(entry, state, now);
}

/** First upcoming broadcast per title. */
export function indexUpcoming(items: AiringScheduleItem[]): Map<number, UpcomingEpisode> {
  const map = new Map<number, UpcomingEpisode>();
  for (const item of items) {
    const id = item.media?.id;
    if (id === undefined) continue;
    const known = map.get(id);
    if (!known || item.airingAt < known.airingAt) {
      map.set(id, { episode: item.episode, airingAt: item.airingAt });
    }
  }
  return map;
}

/** The week's schedule, shared by Home and Library through one cached query. */
export function useUpcomingEpisodes() {
  const query = useAiringWindow(AIRING_WINDOW_HOURS);
  const upcoming = useMemo(() => indexUpcoming(query.data ?? []), [query.data]);
  return { query, upcoming };
}

/**
 * How many episodes can actually have been watched: all of them once a show has
 * finished, the ones broadcast so far while it airs, and null when that cannot
 * be known - in which case nothing offers to mark them.
 */
export function availableUnits({ status, total, nextEpisode }: {
  status: string | null | undefined;
  total: number | null;
  nextEpisode: number | null | undefined;
}): number | null {
  if (status === 'NOT_YET_RELEASED') return null;
  if (status === 'FINISHED' || status === 'CANCELLED') return total;
  return nextEpisode && nextEpisode > 1 ? nextEpisode - 1 : null;
}

export type BulkAction = { kind: 'finish' } | { kind: 'catchUp'; episode: number };

/** The one bulk action worth offering, if any. One episode left is just a log. */
export function bulkAction(progress: number, available: number | null, total: number | null): BulkAction | null {
  if (available === null || available - progress < 2) return null;
  return total !== null && available >= total ? { kind: 'finish' } : { kind: 'catchUp', episode: available };
}

export function bulkLabel(action: BulkAction, isManga: boolean): string {
  if (action.kind === 'finish') return isManga ? 'Mark as read' : 'Mark as watched';
  return `Catch up to ${isManga ? 'chapter' : 'episode'} ${action.episode}`;
}

/** Ongoing manga has no known end, but holding the button still has to stop somewhere. */
const OPEN_ENDED_CHAPTERS = 50;

/** How many episodes can be logged from here: up to the last one that is out. */
export function loggable(entry: LibraryEntry, upcoming: UpcomingEpisode | undefined): number {
  const total = totalUnits(entry);
  const aired = upcoming ? upcoming.episode - 1 : null;
  // An anime with no known length and no schedule only takes one at a time.
  const openEnded = entry.mediaType === 'MANGA' ? entry.progress + OPEN_ENDED_CHAPTERS : 0;
  const ceiling = Math.min(aired ?? total ?? openEnded, total ?? Infinity);
  // Somebody ahead of the schedule can still log the one in front of them.
  return Math.max(1, ceiling - entry.progress);
}
