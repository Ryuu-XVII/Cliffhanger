import { create } from 'zustand';

import type { AniListMedia, AniListMediaLite } from '@/api/anilist/types';
import { scheduleAutoSync } from '@/data/autoSync';
import { isGuestUid, localStore } from '@/data/localStore';
import {
  ACTIVE_STATUSES,
  emptyEntry,
  isActiveEntry,
  type CustomList,
  type EntrySnapshot,
  type LibraryEntry,
  type ListStatus,
  type MediaType,
} from '@/data/models';
import { syncNow } from '@/data/sync';
import { enqueueMany, pendingCount, retryStuck, type SyncOp } from '@/data/syncQueue';
import { mediaTypeOf, toSnapshot } from '@/data/transforms';

/**
 * The library store is the app-wide source of truth for user data. Every
 * mutation is applied locally and synchronously first (F-05 demands the +1 be
 * instant), then persisted to local storage, then queued for the backend.
 * The network is never on the critical path of an interaction.
 */

type SyncOrigin = NonNullable<SyncOp['origin']>;

interface LibraryState {
  uid: string | null;
  hydrated: boolean;
  entries: Record<string, LibraryEntry>;
  lists: CustomList[];
  pending: number;
  syncing: boolean;
  lastSyncedAt: number | null;
  /** Set when a pull overwrote a local edit, so the UI can warn (F-23). */
  conflictWarning: string | null;

  hydrate: (uid: string) => void;
  clearSession: () => void;
  /** `retry` also re-sends changes that were given up on. Never rejects. */
  sync: (options?: { retry?: boolean }) => Promise<void>;
  dismissConflict: () => void;

  add: (media: AniListMediaLite | AniListMedia, status?: ListStatus) => LibraryEntry;
  remove: (anilistId: number) => LibraryEntry | null;
  update: (anilistId: number, patch: Partial<LibraryEntry>) => LibraryEntry | null;
  /**
   * Writes an entry back verbatim - used by undo and by the AniList import.
   * Pass 'anilist' as the origin when the entry came from AniList so F-23's
   * write-back does not immediately push it straight back out again, and
   * `preserveUpdatedAt` when the caller's timestamp is the meaningful one: an
   * import carries the remote edit time, and re-stamping it would make every
   * imported row look locally newer and be skipped on the next import.
   */
  restore: (entry: LibraryEntry, options?: RestoreOptions) => void;
  /** Batched `restore` - one store write and one queue write for the whole set. */
  restoreMany: (entries: LibraryEntry[], options?: RestoreOptions) => void;
  /**
   * Merges fresh AniList data into the denormalised catalogue snapshot.
   *
   * A snapshot is captured once when a title is added and was never updated
   * again, so a series added while airing kept `totalEpisodes: null` forever -
   * which silently disables auto-complete, the progress bar and the airing
   * sort for it, permanently. Callers pass only the fields they actually know,
   * so a partial source (an airing row) cannot blank out a richer one.
   *
   * Deliberately does not stamp `updatedAt` or queue a sync: this is cache
   * data, not a user edit, and treating it as one would make merely opening a
   * screen fight the last-write-wins rule on every other device.
   *
   * The exception is progress the new episode count proves wrong. That is
   * corrected and saved like any other edit, see `settleProgress`.
   */
  refreshSnapshot: (anilistId: number, patch: Partial<EntrySnapshot>) => void;
  /** Queues every local entry and list for upload - used on guest sign-in. */
  queueFullResync: () => void;

  setStatus: (anilistId: number, status: ListStatus) => void;
  setProgress: (anilistId: number, progress: number) => ProgressOutcome;
  increment: (anilistId: number, delta?: number) => ProgressOutcome;
  /**
   * Marks the whole series watched in one go. A title with nothing logged was
   * seen some other time, so it gets no finish date rather than a false "today".
   */
  finish: (anilistId: number) => ProgressOutcome;
  setScore: (anilistId: number, score: number | null) => void;

  createList: (name: string) => CustomList;
  /** Adds lists from a backup, keeping any that are already here. */
  restoreLists: (lists: CustomList[]) => void;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  toggleListMembership: (anilistId: number, listId: string) => void;
}

export interface RestoreOptions {
  origin?: SyncOrigin;
  preserveUpdatedAt?: boolean;
}

export interface ProgressOutcome {
  entry: LibraryEntry | null;
  /** Snapshot of the entry before the change, for undo. */
  previous: LibraryEntry | null;
  completed: boolean;
  /** True when a rewatch pass finished and the counter ticked up (F-17). */
  rewatchCompleted: boolean;
}

const NO_OP: ProgressOutcome = {
  entry: null,
  previous: null,
  completed: false,
  rewatchCompleted: false,
};

export const useLibraryStore = create<LibraryState>((set, get) => {
  let activeSync: { uid: string; repeat: boolean } | null = null;

  function persist(entries: Record<string, LibraryEntry>): void {
    const uid = get().uid;
    if (uid) localStore.writeEntries(uid, entries);
  }

  function persistLists(lists: CustomList[]): void {
    const uid = get().uid;
    if (uid) localStore.writeLists(uid, lists);
  }

  function autoSync(): void {
    scheduleAutoSync(() => void get().sync());
  }

  type PendingOp = Omit<SyncOp, 'queuedAt' | 'attempts' | 'lastError'>;

  /**
   * A guest has no account to push to, so queueing their writes only inflates a
   * "N changes waiting to sync" badge that can never clear - the sync pass
   * skips guest uids outright. Nothing is lost by not queueing: signing in
   * migrates the library and `queueFullResync` enqueues the whole thing then.
   */
  function queueOps(ops: PendingOp[]): void {
    const uid = get().uid;
    if (!uid || isGuestUid(uid) || ops.length === 0) return;
    enqueueMany(uid, ops);
    set({ pending: pendingCount(uid) });
    autoSync();
  }

  function queueOp(op: PendingOp): void {
    queueOps([op]);
  }

  function entryOp(entry: LibraryEntry, origin: SyncOrigin = 'local'): PendingOp {
    return { key: `entry:${entry.anilistId}`, type: 'entry.upsert', payload: entry, origin };
  }

  function queueEntry(entry: LibraryEntry, origin: SyncOrigin = 'local'): void {
    queueOp(entryOp(entry, origin));
  }

  /**
   * Now, or just after the copy being replaced if this device's clock is behind
   * the one that saved it. Otherwise sync would take the edit for an old one.
   */
  function editTime(anilistId: number): number {
    return Math.max(Date.now(), (get().entries[String(anilistId)]?.updatedAt ?? 0) + 1);
  }

  function commit(
    entry: LibraryEntry,
    origin: SyncOrigin = 'local',
    preserveUpdatedAt = false,
  ): LibraryEntry {
    const stamped = preserveUpdatedAt ? entry : { ...entry, updatedAt: editTime(entry.anilistId) };
    const entries = { ...get().entries, [String(stamped.anilistId)]: stamped };
    set({ entries });
    persist(entries);
    queueEntry(stamped, origin);
    return stamped;
  }

  return {
    uid: null,
    hydrated: false,
    entries: {},
    lists: [],
    pending: 0,
    syncing: false,
    lastSyncedAt: null,
    conflictWarning: null,

    hydrate: (uid) => {
      if (get().uid !== uid) activeSync = null;
      const meta = localStore.readMeta(uid);
      set({
        uid,
        entries: localStore.readEntries(uid),
        lists: localStore.readLists(uid),
        pending: pendingCount(uid),
        syncing: activeSync !== null,
        lastSyncedAt: meta.lastSyncedAt,
        hydrated: true,
      });
    },

    clearSession: () => {
      activeSync = null;
      set({
        uid: null,
        entries: {},
        lists: [],
        pending: 0,
        syncing: false,
        hydrated: false,
        lastSyncedAt: null,
        conflictWarning: null,
      });
    },

    sync: async (options) => {
      const uid = get().uid;
      if (!uid) return;
      if (options?.retry) retryStuck(uid);
      if (activeSync?.uid === uid) {
        activeSync.repeat = true;
        return;
      }

      const pass = { uid, repeat: false };
      activeSync = pass;
      set({ syncing: true });
      try {
        const result = await syncNow(uid);
        if (activeSync !== pass) return;
        const meta = localStore.readMeta(uid);
        set({
          entries: localStore.readEntries(uid),
          lists: localStore.readLists(uid),
          pending: pendingCount(uid),
          lastSyncedAt: meta.lastSyncedAt,
          conflictWarning:
            result.conflicts.some((conflict) => conflict.winner === 'remote')
              ? 'Some entries were updated on another device and replaced your local changes.'
              : get().conflictWarning,
        });
      } catch {
        // Offline or the server is down. What was not sent is still queued.
        if (activeSync === pass) set({ pending: pendingCount(uid) });
      } finally {
        if (activeSync === pass) {
          activeSync = null;
          set({ syncing: false });
          if (pass.repeat) autoSync();
        }
      }
    },

    dismissConflict: () => set({ conflictWarning: null }),

    add: (media, status = 'PLANNING') => {
      const existing = get().entries[String(media.id)];
      if (existing) return existing;

      const type: MediaType = mediaTypeOf(media);
      const base = emptyEntry(media.id, toSnapshot(media));
      const entry: LibraryEntry = {
        ...base,
        malId: media.idMal ?? null,
        mediaType: type,
        status,
        // Filing something as completed means all of it was watched.
        progress: status === 'COMPLETED' ? (totalUnits({ ...base, mediaType: type }) ?? 0) : 0,
        startedAt: ACTIVE_STATUSES.has(status) ? Date.now() : null,
      };
      return commit(entry);
    },

    remove: (anilistId) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return null;

      const entries = { ...get().entries };
      delete entries[String(anilistId)];
      set({ entries });
      persist(entries);

      queueOp({ key: `entry:${anilistId}`, type: 'entry.delete', payload: anilistId });
      return entry;
    },

    update: (anilistId, patch) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return null;
      return commit({ ...entry, ...patch });
    },

    restore: (entry, options = {}) => {
      commit(entry, options.origin ?? 'local', options.preserveUpdatedAt ?? false);
    },

    restoreMany: (incoming, options = {}) => {
      if (incoming.length === 0) return;
      const origin = options.origin ?? 'local';
      const preserve = options.preserveUpdatedAt ?? false;
      const entries = { ...get().entries };
      const ops: PendingOp[] = [];
      for (const entry of incoming) {
        const stamped = preserve ? entry : { ...entry, updatedAt: editTime(entry.anilistId) };
        entries[String(stamped.anilistId)] = stamped;
        ops.push(entryOp(stamped, origin));
      }

      set({ entries });
      persist(entries);
      queueOps(ops);
    },

    refreshSnapshot: (anilistId, patch) => {
      const key = String(anilistId);
      const entry = get().entries[key];
      if (!entry) return;

      const snapshot = { ...entry.snapshot, ...patch };
      // A blank count means the source does not know, not that there is none.
      snapshot.totalEpisodes ??= entry.snapshot.totalEpisodes;
      snapshot.totalChapters ??= entry.snapshot.totalChapters;
      snapshot.totalVolumes ??= entry.snapshot.totalVolumes;
      // Cheap equality guard: this runs on every detail render and on every
      // airing refresh, and a no-op write would churn storage and re-render
      // the library for nothing.
      const settled = settleProgress(entry, snapshot);
      if (settled) {
        commit(settled);
        return;
      }
      if (JSON.stringify(entry.snapshot) === JSON.stringify(snapshot)) return;

      const entries = { ...get().entries, [key]: { ...entry, snapshot } };
      set({ entries });
      persist(entries);
    },

    queueFullResync: () => {
      const state = get();
      queueOps([
        ...Object.values(state.entries).map((entry) => entryOp(entry)),
        ...state.lists.map((list) => ({
          key: `list:${list.id}`,
          type: 'list.upsert' as const,
          payload: list,
        })),
      ]);
    },

    setStatus: (anilistId, status) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return;

      // Tapping the list it is already in must not restart a rewatch.
      if (entry.status === status && status !== 'COMPLETED') return;

      const next: LibraryEntry = { ...entry, status };
      const total = totalUnits(entry);

      if (status === 'COMPLETED') {
        // Nothing logged means it was seen some other time; see `finish`.
        next.completedAt = entry.completedAt ?? (entry.progress > 0 ? Date.now() : null);
        if (total) next.progress = total;
      }
      if (status === 'WATCHING' && !entry.startedAt) next.startedAt = Date.now();
      if (status === 'REWATCHING') {
        // A rewatch starts from zero but keeps the completion history.
        next.progress = 0;
        next.startedAt = Date.now();
      }
      commit(next);
    },

    setProgress: (anilistId, progress) => applyProgress(anilistId, () => progress),

    increment: (anilistId, delta = 1) =>
      applyProgress(anilistId, (current) => current + delta),

    finish: (anilistId) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return NO_OP;
      const total = totalUnits(entry);
      if (total !== null && total > 0 && entry.progress < total) {
        return applyProgress(anilistId, () => total, entry.progress > 0);
      }
      // No known length, or every episode is in but the status never moved.
      if (entry.status === 'COMPLETED') return NO_OP;
      const updated = commit({
        ...entry,
        status: 'COMPLETED',
        completedAt: entry.progress > 0 ? Date.now() : entry.completedAt,
      });
      return { entry: updated, previous: entry, completed: true, rewatchCompleted: false };
    },

    setScore: (anilistId, score) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return;
      commit({ ...entry, score });
    },

    createList: (name) => {
      const list: CustomList = {
        id: `list-${Date.now().toString(36)}`,
        name: name.trim(),
        order: get().lists.length,
        createdAt: Date.now(),
      };
      const lists = [...get().lists, list];
      set({ lists });
      persistLists(lists);

      queueOp({ key: `list:${list.id}`, type: 'list.upsert', payload: list });
      return list;
    },

    restoreLists: (incoming) => {
      const known = new Set(get().lists.map((list) => list.id));
      const added = incoming.filter((list) => !known.has(list.id));
      if (added.length === 0) return;
      const lists = [...get().lists, ...added];
      set({ lists });
      persistLists(lists);
      queueOps(added.map((list) => ({ key: `list:${list.id}`, type: 'list.upsert' as const, payload: list })));
    },

    renameList: (id, name) => {
      const lists = get().lists.map((list) =>
        list.id === id ? { ...list, name: name.trim() } : list,
      );
      set({ lists });
      persistLists(lists);

      const updated = lists.find((list) => list.id === id);
      if (updated) queueOp({ key: `list:${id}`, type: 'list.upsert', payload: updated });
    },

    deleteList: (id) => {
      const lists = get().lists.filter((list) => list.id !== id);
      set({ lists });
      persistLists(lists);

      // Drop the membership from every entry so nothing points at a dead list.
      const entries = { ...get().entries };
      const ops: PendingOp[] = [];
      for (const [key, entry] of Object.entries(entries)) {
        if (entry.customListIds.includes(id)) {
          const next: LibraryEntry = {
            ...entry,
            customListIds: entry.customListIds.filter((listId) => listId !== id),
            updatedAt: editTime(entry.anilistId),
          };
          entries[key] = next;
          ops.push(entryOp(next));
        }
      }
      if (ops.length > 0) {
        set({ entries });
        persist(entries);
      }

      ops.push({ key: `list:${id}`, type: 'list.delete', payload: id });
      queueOps(ops);
    },

    toggleListMembership: (anilistId, listId) => {
      const entry = get().entries[String(anilistId)];
      if (!entry) return;
      const has = entry.customListIds.includes(listId);
      commit({
        ...entry,
        customListIds: has
          ? entry.customListIds.filter((id) => id !== listId)
          : [...entry.customListIds, listId],
      });
    },
  };

  /**
   * F-04: progress changes clamp to the episode count, auto-complete on the
   * final episode, and report enough for the caller to offer an undo.
   */
  function applyProgress(
    anilistId: number,
    next: (current: number) => number,
    /** False when the watching happened at some unknown earlier time. */
    dated = true,
  ): ProgressOutcome {
    const entry = get().entries[String(anilistId)];
    if (!entry) return NO_OP;

    const previous = entry;
    const total = totalUnits(entry);
    const raw = next(entry.progress);
    const clamped = Math.max(0, total === null ? raw : Math.min(raw, total));

    if (clamped === entry.progress) {
      return { entry, previous, completed: false, rewatchCompleted: false };
    }

    const updated: LibraryEntry = { ...entry, progress: clamped };
    if (dated && !updated.startedAt && clamped > 0) updated.startedAt = Date.now();

    let completed = false;
    let rewatchCompleted = false;

    if (total !== null && clamped >= total && total > 0) {
      completed = true;
      if (entry.status === 'REWATCHING') {
        rewatchCompleted = true;
        updated.rewatches = entry.rewatches + 1;
      }
      updated.status = 'COMPLETED';
      if (dated) updated.completedAt = Date.now();
    } else if (entry.status === 'COMPLETED') {
      if (clamped === entry.progress - 1) {
        // Taking the last episode back undoes finishing it, rewatch included.
        updated.status = entry.rewatches > 0 ? 'REWATCHING' : 'WATCHING';
        updated.rewatches = Math.max(0, entry.rewatches - 1);
        if (entry.rewatches === 0) updated.completedAt = null;
      } else if (clamped > 0 && clamped < entry.progress) {
        // Going back to an earlier episode is watching it again.
        updated.status = 'REWATCHING';
      }
    } else if (!isActiveEntry(entry) && clamped > entry.progress) {
      // Logging an episode on a planned or dropped title resumes it.
      updated.status = 'WATCHING';
    }

    return { entry: commit(updated), previous, completed, rewatchCompleted };
  }
});

/**
 * AniList often leaves the episode count blank until a show ends, and nothing
 * can cap progress until it is known. Once it is, a count past the end comes
 * back to the last episode, and a series already logged to the end completes
 * as it would have on the final tap. Null when nothing needs correcting.
 *
 * Anime only: chapter counts vary by edition, so being past AniList's is normal.
 */
function settleProgress(entry: LibraryEntry, snapshot: EntrySnapshot): LibraryEntry | null {
  const total = snapshot.totalEpisodes;
  if (entry.mediaType === 'MANGA' || !total || entry.progress < total) return null;
  const learned = entry.snapshot.totalEpisodes === null;
  if (entry.progress === total && !(learned && isActiveEntry(entry))) return null;

  const settled: LibraryEntry = { ...entry, snapshot, progress: total };
  if (isActiveEntry(entry)) {
    if (entry.status === 'REWATCHING') settled.rewatches = entry.rewatches + 1;
    settled.status = 'COMPLETED';
    settled.completedAt = Date.now();
  }
  return settled;
}

/** Episodes for anime, chapters for manga (F-25). */
export function totalUnits(entry: LibraryEntry): number | null {
  if (entry.mediaType === 'MANGA') return entry.snapshot.totalChapters ?? null;
  return entry.snapshot.totalEpisodes ?? null;
}

export function unitNoun(entry: LibraryEntry, plural = false): string {
  const noun = entry.mediaType === 'MANGA' ? 'chapter' : 'episode';
  return plural ? `${noun}s` : noun;
}

export function unitNounCapitalised(entry: LibraryEntry, plural = false): string {
  const noun = unitNoun(entry, plural);
  return noun.charAt(0).toUpperCase() + noun.slice(1);
}

/* ----------------------------- selectors ----------------------------- */

/**
 * DO NOT pass this straight to useLibraryStore(). It builds a new object on
 * every call, and Zustand v5 compares snapshots by reference - handing it to
 * the hook is an infinite render loop that React kills with "Maximum update
 * depth exceeded". Select the stable `entries` map and derive with useMemo.
 */
export function countByStatus(
  entries: Record<string, LibraryEntry>,
): Record<ListStatus, number> {
  const counts: Record<ListStatus, number> = {
    WATCHING: 0,
    PLANNING: 0,
    COMPLETED: 0,
    ON_HOLD: 0,
    DROPPED: 0,
    REWATCHING: 0,
  };
  for (const entry of Object.values(entries)) counts[entry.status] += 1;
  return counts;
}
