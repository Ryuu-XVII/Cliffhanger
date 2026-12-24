import { readJson, writeJson } from '@/api/kv';

/**
 * F-10 - progress updates queue locally and sync when back online.
 *
 * Ops are coalesced by key, so tapping +1 eight times offline results in one
 * write carrying the final state rather than eight. Every op is idempotent: it
 * writes the whole entry document, keyed by anilistId (§8), so a replay after a
 * crash can never duplicate or double-increment anything.
 */

export type SyncOpType =
  | 'entry.upsert'
  | 'entry.delete'
  | 'list.upsert'
  | 'list.delete'
  | 'settings.update'
  | 'profile.update';

export interface SyncOp {
  /** Coalescing key: one pending op per target document. */
  key: string;
  type: SyncOpType;
  payload: unknown;
  queuedAt: number;
  attempts: number;
  lastError: string | null;
  /**
   * Where the change came from. F-23 mirrors local edits out to AniList, so an
   * entry that arrived *from* AniList must not be echoed straight back - it is
   * already the remote truth, and bouncing it wastes a rate-limited write.
   */
  origin?: 'local' | 'anilist';
}

const QUEUE_KEY = (uid: string): string => `sync:${uid}:queue`;
let lastQueuedAt = 0;

export function readQueue(uid: string): SyncOp[] {
  return readJson<SyncOp[]>(QUEUE_KEY(uid)) ?? [];
}

function writeQueue(uid: string, ops: SyncOp[]): void {
  writeJson(QUEUE_KEY(uid), ops);
}

export function enqueue(uid: string, op: Omit<SyncOp, 'queuedAt' | 'attempts' | 'lastError'>): void {
  enqueueMany(uid, [op]);
}

/**
 * Coalesces a batch into the queue with a single read and a single write.
 * Enqueuing one at a time is O(n^2) over the whole queue, which is what made a
 * large AniList import stall - it rewrote every pending op once per row.
 */
export function enqueueMany(
  uid: string,
  ops: Array<Omit<SyncOp, 'queuedAt' | 'attempts' | 'lastError'>>,
): void {
  if (ops.length === 0) return;
  const incoming = new Map(ops.map((op) => [op.key, op]));
  const previous = readQueue(uid);
  // Two edits can share the same millisecond. The queue timestamp also identifies
  // the version being uploaded, so it must advance when an op is replaced.
  const newest = previous.reduce((time, op) => Math.max(time, op.queuedAt), lastQueuedAt);
  const queuedAt = (lastQueuedAt = Math.max(Date.now(), newest + 1));
  const queue = previous.filter((existing) => !incoming.has(existing.key));
  for (const op of incoming.values()) {
    queue.push({ ...op, queuedAt, attempts: 0, lastError: null });
  }
  writeQueue(uid, queue);
}

type OpVersion = Pick<SyncOp, 'key' | 'queuedAt'>;

function sameVersion(op: SyncOp, version: OpVersion): boolean {
  return op.key === version.key && op.queuedAt === version.queuedAt;
}

export function removeOp(uid: string, version: OpVersion): void {
  writeQueue(
    uid,
    readQueue(uid).filter((op) => !sameVersion(op, version)),
  );
}

export function markFailed(uid: string, version: OpVersion, error: string): void {
  const queue = readQueue(uid).map((op) =>
    sameVersion(op, version) ? { ...op, attempts: op.attempts + 1, lastError: error } : op,
  );
  writeQueue(uid, queue);
}

/** Gives ops that ran out of attempts another go, for when the user asks. */
export function retryStuck(uid: string): void {
  const queue = readQueue(uid);
  if (!queue.some((op) => op.attempts >= MAX_SYNC_ATTEMPTS)) return;
  writeQueue(uid, queue.map((op) => (op.attempts >= MAX_SYNC_ATTEMPTS ? { ...op, attempts: 0 } : op)));
}

export function clearQueue(uid: string): void {
  writeQueue(uid, []);
}

export function pendingCount(uid: string): number {
  return readQueue(uid).length;
}

/** Ops that have failed this many times are surfaced to the user, not retried silently. */
export const MAX_SYNC_ATTEMPTS = 5;

export function stuckOps(uid: string): SyncOp[] {
  return readQueue(uid).filter((op) => op.attempts >= MAX_SYNC_ATTEMPTS);
}
