import {
  deleteMediaListEntryByMediaId,
  hasAniListToken,
  saveMediaListEntry,
} from '@/api/anilist';
import { isOnline } from '@/api/http';
import { timestampToFuzzyDate } from '@/utils/time';
import { isGuestUid, localStore } from './localStore';
import type { CustomList, LibraryEntry, UserSettings } from './models';
import * as remote from './remote';
import { toAniListStatus } from './transforms';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  markFailed,
  MAX_SYNC_ATTEMPTS,
  readQueue,
  removeOp,
  type SyncOp,
} from './syncQueue';

/**
 * Drains the offline write queue, then pulls anything newer from Supabase.
 *
 * Conflict strategy (§6.3 F-23): last write wins, decided by `updatedAt`, and a
 * conflict is *reported* rather than swallowed so the UI can warn the user.
 */

export interface SyncResult {
  pushed: number;
  pulled: number;
  failed: number;
  conflicts: Conflict[];
  skipped: 'offline' | 'no-remote' | null;
}

export interface Conflict {
  anilistId: number;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  winner: 'local' | 'remote';
}

/** The connection dropped, as opposed to the server refusing the write. */
function isConnectionError(error: unknown): boolean {
  return /network request failed|failed to fetch|fetch failed|timed? ?out|aborted/i.test(
    error instanceof Error ? error.message : String(error),
  );
}

const running = new Map<string, Promise<SyncResult>>();

/** Concurrent triggers for the same account share one pass. */
export function syncNow(uid: string): Promise<SyncResult> {
  const existing = running.get(uid);
  if (existing) return existing;
  const pass = run(uid).finally(() => {
    running.delete(uid);
  });
  running.set(uid, pass);
  return pass;
}

async function run(uid: string): Promise<SyncResult> {
  const result: SyncResult = { pushed: 0, pulled: 0, failed: 0, conflicts: [], skipped: null };

  // Guest libraries stay local until Supabase returns a real account id.
  if (isGuestUid(uid)) {
    result.skipped = 'no-remote';
    return result;
  }

  if (!remote.remoteAvailable()) {
    result.skipped = 'no-remote';
    return result;
  }
  if (!isOnline()) {
    result.skipped = 'offline';
    return result;
  }

  const queue = readQueue(uid);
  // Last write wins, so an edit made offline must not replace a later one that
  // another device has already saved.
  const edited = queue.filter((op) => op.type === 'entry.upsert' && op.attempts < MAX_SYNC_ATTEMPTS)
    .map((op) => (op.payload as LibraryEntry).anilistId);
  const versions = edited.length > 0 ? await remote.entryVersions(uid, edited) : new Map<number, number>();

  for (const op of queue) {
    if (op.attempts >= MAX_SYNC_ATTEMPTS) {
      result.failed += 1;
      continue;
    }
    if (op.type === 'entry.upsert') {
      const { anilistId, updatedAt } = op.payload as LibraryEntry;
      const saved = versions.get(anilistId) ?? 0;
      if (saved > updatedAt) {
        removeOp(uid, op);
        result.conflicts.push({ anilistId, localUpdatedAt: updatedAt, remoteUpdatedAt: saved, winner: 'remote' });
        continue;
      }
    }
    try {
      await apply(uid, op);
      removeOp(uid, op);
      result.pushed += 1;
    } catch (error) {
      // Losing signal is not the edit's fault. Counting it would retire good
      // edits after a few bad connections, and they would never sync.
      if (isConnectionError(error)) throw error;
      markFailed(uid, op, error instanceof Error ? error.message : String(error));
      result.failed += 1;
    }
  }

  const { entries: remoteEntries, lists: remoteLists, authoritative } = await remote.pullLibrary(uid);
  // Re-read the queue after the fetch. An add, edit, or delete made while a
  // request was in flight belongs to the next pass.
  const pending = new Set(readQueue(uid).map((op) => op.key));
  const local = localStore.readEntries(uid);
  // Only the authenticated snapshot can establish that an omitted title was deleted.
  if (authoritative) {
    const remoteIds = new Set(remoteEntries.map((entry) => String(entry.anilistId)));
    for (const localKey of Object.keys(local)) {
      if (!remoteIds.has(localKey) && !pending.has(`entry:${localKey}`)) {
        delete local[localKey];
        result.pulled += 1;
      }
    }
  }

  for (const incoming of remoteEntries) {
    const localKey = String(incoming.anilistId);
    if (pending.has(`entry:${localKey}`)) continue;
    const existing = local[localKey];

    if (!existing) {
      local[localKey] = incoming;
      result.pulled += 1;
      continue;
    }

    if (existing.updatedAt === incoming.updatedAt) continue;

    // Nothing is waiting to upload for this title, so a newer copy is just news
    // from another device, not a conflict to warn about.
    if (existing.updatedAt < incoming.updatedAt) {
      local[localKey] = incoming;
      result.pulled += 1;
    }
  }

  const localLists = new Map(localStore.readLists(uid).map((list) => [list.id, list]));
  const lists = new Map(authoritative ? [] : localLists);
  for (const list of remoteLists) lists.set(list.id, list);
  for (const op of pending) {
    if (!op.startsWith('list:')) continue;
    const id = op.slice('list:'.length);
    const localList = localLists.get(id);
    if (localList) lists.set(id, localList);
    else lists.delete(id);
  }
  if (authoritative) {
    for (const [key, entry] of Object.entries(local)) {
      const memberships = entry.customListIds ?? [];
      const customListIds = memberships.filter((id) => lists.has(id));
      if (customListIds.length !== memberships.length) {
        local[key] = { ...entry, customListIds };
      }
    }
  }
  localStore.writeEntries(uid, local);
  localStore.writeLists(uid, [...lists.values()].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt));

  // Restore account preferences on a new device, but never overwrite a local
  // settings edit that is still waiting to upload.
  const remoteProfile = await remote.pullProfile(uid);
  const settingsStore = useSettingsStore.getState();
  const hasRemoteSettings = Object.keys(remoteProfile?.settings ?? {}).length > 0;
  if (!hasRemoteSettings && settingsStore.uid === uid) {
    // A new account. The server reads these to decide who gets alerts.
    await remote.pushSettings(uid, settingsStore.settings);
  } else if (
    remoteProfile?.settings && settingsStore.uid === uid &&
    !readQueue(uid).some((op) => op.type === 'settings.update')
  ) {
    settingsStore.replace({ ...settingsStore.settings, ...remoteProfile.settings });
  }

  localStore.writeMeta(uid, { lastSyncedAt: Date.now() });

  return result;
}

async function apply(uid: string, op: SyncOp): Promise<void> {
  switch (op.type) {
    case 'entry.upsert':
      await remote.pushEntry(uid, op.payload as LibraryEntry);
      await mirrorToAniList(op);
      return;
    case 'entry.delete':
      await remote.deleteEntry(uid, op.payload as number);
      await mirrorDeleteToAniList(op);
      return;
    case 'list.upsert':
      await remote.pushList(uid, op.payload as CustomList);
      return;
    case 'list.delete':
      await remote.deleteList(uid, op.payload as string);
      return;
    case 'settings.update':
      await remote.pushSettings(uid, op.payload as UserSettings);
      return;
    case 'profile.update':
      await remote.pushProfile(op.payload as Parameters<typeof remote.pushProfile>[0]);
      return;
  }
}

/**
 * F-23 write-back. A linked AniList account is meant to be the user's real
 * list, so every local edit mirrors outward on the same queue drain that
 * pushes to our own backend.
 *
 * Failure here is deliberately swallowed rather than thrown. The queue op has
 * already succeeded against our backend, and rethrowing would mark the whole op
 * failed and replay the backend write forever because AniList is rate limited
 * or the token expired. The local library stays correct either way; the next
 * edit to the same title re-attempts the mirror.
 */
async function mirrorToAniList(op: SyncOp): Promise<void> {
  if (op.origin === 'anilist') return;
  if (!hasAniListToken()) return;

  const entry = op.payload as LibraryEntry;
  try {
    await saveMediaListEntry({
      mediaId: entry.anilistId,
      status: toAniListStatus(entry.status),
      score: entry.score,
      progress: entry.progress,
      progressVolumes: entry.progressVolumes,
      repeat: entry.rewatches,
      notes: entry.notes,
      private: entry.private,
      startedAt: timestampToFuzzyDate(entry.startedAt),
      completedAt: timestampToFuzzyDate(entry.completedAt),
    });
  } catch {
    /* Rate limited, offline, or token revoked - see the note above. */
  }
}

async function mirrorDeleteToAniList(op: SyncOp): Promise<void> {
  if (op.origin === 'anilist') return;
  if (!hasAniListToken()) return;

  try {
    await deleteMediaListEntryByMediaId(op.payload as number);
  } catch {
    /* Same reasoning as mirrorToAniList. */
  }
}
