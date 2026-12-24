import { useCallback } from 'react';
import { create } from 'zustand';

import { resolveTitle } from '@/data/titles';
import type { AniListMedia, AniListMediaLite } from '@/api/anilist/types';
import type { LibraryEntry } from '@/data/models';
import type { BulkAction } from './nextEpisode';
import { unitNounCapitalised, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';

/**
 * F-04 and F-05 in one place, so the +1 on the home screen, the +1 on a library
 * card and the counter on the detail screen cannot drift apart.
 *
 * Every path here is synchronous. Storage writes and sync queueing happen
 * inside the store, and neither is awaited before the UI updates.
 */

interface CelebrationState {
  entry: LibraryEntry | null;
  rewatchCount: number;
  show: (entry: LibraryEntry, rewatchCount: number) => void;
  hide: () => void;
}

export const useCelebrationStore = create<CelebrationState>((set) => ({
  entry: null,
  rewatchCount: 0,
  show: (entry, rewatchCount) => set({ entry, rewatchCount }),
  hide: () => set({ entry: null, rewatchCount: 0 }),
}));

export function useProgressActions() {
  const increment = useLibraryStore((state) => state.increment);
  const setProgress = useLibraryStore((state) => state.setProgress);
  const restore = useLibraryStore((state) => state.restore);
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const celebrate = useCelebrationStore((state) => state.show);

  const logEpisode = useCallback(
    (anilistId: number, delta = 1) => {
      const outcome = increment(anilistId, delta);
      const { entry, previous, completed, rewatchCompleted } = outcome;
      if (!entry || !previous) return outcome;

      const title = resolveTitle(entry.snapshot.title, language);
      const nounCapitalised = unitNounCapitalised(entry);

      if (completed) {
        // The orchestrated moment (§9), with the undo still reachable.
        celebrate(entry, rewatchCompleted ? entry.rewatches : 0);
        toast.undo(`Completed ${title}`, () => restore(previous));
      } else if (entry.progress !== previous.progress) {
        const first = previous.progress + 1;
        toast.undo(
          entry.progress > first
            ? `${nounCapitalised}s ${first} to ${entry.progress} logged`
            : `${nounCapitalised} ${entry.progress} logged`,
          () => restore(previous),
        );
      }

      return outcome;
    },
    [increment, restore, language, celebrate],
  );

  const setEpisode = useCallback(
    (anilistId: number, value: number) => {
      const outcome = setProgress(anilistId, value);
      const { entry, previous, completed, rewatchCompleted } = outcome;
      if (!entry || !previous) return outcome;

      if (completed) {
        celebrate(entry, rewatchCompleted ? entry.rewatches : 0);
        toast.undo(`Completed ${resolveTitle(entry.snapshot.title, language)}`, () =>
          restore(previous),
        );
      } else if (entry.progress !== previous.progress) {
        // A tap in the grid can move progress a long way, so it can be taken back.
        toast.undo(
          entry.progress === 0
            ? 'Progress cleared'
            : `${unitNounCapitalised(entry)} ${entry.progress} is now your last`,
          () => restore(previous),
        );
      }
      return outcome;
    },
    [setProgress, restore, language, celebrate],
  );

  /**
   * Marks a series watched, or everything aired so far, adding it first if it
   * is not in the library. Undo puts things back exactly, including removal.
   */
  const logMany = useCallback(
    (target: number | AniListMediaLite | AniListMedia, action: BulkAction) => {
      const store = useLibraryStore.getState();
      const id = typeof target === 'number' ? target : target.id;
      const before = store.entries[String(id)] ?? null;
      if (!before) {
        if (typeof target === 'number') return;
        store.add(target, 'PLANNING');
      }

      const { entry, completed, rewatchCompleted } =
        action.kind === 'finish' ? store.finish(id) : store.setProgress(id, action.episode);
      if (!entry) return;

      const undo = () => {
        if (before) restore(before);
        else useLibraryStore.getState().remove(id);
      };
      const title = resolveTitle(entry.snapshot.title, language);
      if (completed && before && before.progress > 0) {
        // Finishing something you were part-way through is still the moment.
        celebrate(entry, rewatchCompleted ? entry.rewatches : 0);
      }
      toast.undo(completed ? `${title} marked as watched` : `Caught up to episode ${entry.progress}`, undo);
    },
    [restore, language, celebrate],
  );

  return { logEpisode, setEpisode, logMany };
}
