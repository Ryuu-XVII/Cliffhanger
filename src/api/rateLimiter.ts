/**
 * §4.1 - assume a 30 req/min ceiling on AniList and 1 req/sec on MAL. This is a
 * token bucket plus a hard serialising gate; every outbound call passes through
 * it, so the app cannot burst past the limit no matter how many screens mount.
 */
export type RateLimitPriority = 'high' | 'normal';

/** Floor on the token-wait sleep, so a near-full bucket cannot spin. */
const MIN_TOKEN_WAIT_MS = 25;

/**
 * Rejection used when a caller gives up while still queued. Shaped like the
 * DOM's own abort so the HTTP layer can treat both the same way.
 */
export function abortError(): Error {
  const error = new Error('Request was cancelled');
  error.name = 'AbortError';
  return error;
}

interface Waiter {
  resolve: () => void;
  reject: (error: Error) => void;
  /** Set when the caller aborted; the drain loop skips it without spending a token. */
  cancelled: boolean;
}

export class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  /**
   * Two queues rather than one: a background prefetch (a Discover shelf, the
   * Home airing widget) can drain the whole token budget before a user ever
   * opens Search, and FIFO would then make an interactive search wait behind
   * every one of those. High-priority requests are always served first -
   * still capped at the same overall rate, just re-ordered so what the user
   * is actively waiting on is not queued behind work nobody is looking at.
   */
  private queueHigh: Waiter[] = [];
  private queueNormal: Waiter[] = [];
  private draining = false;
  /** Set when a 429 arrives - all traffic pauses until this passes. */
  private penaltyUntil = 0;

  constructor(
    private readonly capacity: number,
    private readonly refillPerMs: number,
    private readonly minGapMs = 0,
  ) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  static perMinute(count: number, minGapMs = 0): RateLimiter {
    return new RateLimiter(count, count / 60_000, minGapMs);
  }

  /** Called by the HTTP layer when the server returns 429. */
  penalise(seconds: number): void {
    this.penaltyUntil = Math.max(this.penaltyUntil, Date.now() + seconds * 1000);
    this.tokens = 0;
    /*
     * Refill from empty starting when the penalty lifts, rather than from the
     * moment the bucket was zeroed.
     *
     * refill() credits tokens for however long has passed since lastRefill, so
     * leaving it alone meant a 60-second penalty handed back the entire minute's
     * capacity the instant it expired - thirty requests fired at once, AniList
     * answered with another 429, and the app sat in that loop instead of
     * recovering. Dating the next refill from the end of the penalty makes
     * recovery a ramp instead of a burst.
     */
    this.lastRefill = this.penaltyUntil;
  }

  /**
   * Waits for a token. Pass a signal to leave the queue if the caller loses
   * interest before its turn comes up.
   *
   * That matters more than it sounds: search-as-you-type enqueues a request per
   * keystroke, and at 30/min the queue hands them out one every two seconds. A
   * twelve-letter title therefore spent twenty-four seconds making eleven
   * requests nobody would ever read - and burned the whole minute's budget
   * doing it, which is what pushed AniList into a 429 and took the rest of the
   * app down with it. An aborted waiter now costs nothing at all.
   */
  async acquire(priority: RateLimitPriority = 'normal', signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw abortError();

    await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject, cancelled: false };
      (priority === 'high' ? this.queueHigh : this.queueNormal).push(waiter);

      if (signal) {
        const onAbort = () => {
          waiter.cancelled = true;
          reject(abortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
        // Detach the listener whichever way this waiter finishes, so a
        // long-lived signal cannot accumulate handlers.
        const detach = () => signal.removeEventListener('abort', onAbort);
        waiter.resolve = () => {
          detach();
          resolve();
        };
        waiter.reject = (error) => {
          detach();
          reject(error);
        };
      }

      void this.drain();
    });
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    if (elapsed <= 0) return;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    this.lastRefill = now;
  }

  /** Drops abandoned waiters so they neither hold up the loop nor spin it. */
  private prune(): void {
    if (this.queueHigh.some((waiter) => waiter.cancelled)) {
      this.queueHigh = this.queueHigh.filter((waiter) => !waiter.cancelled);
    }
    if (this.queueNormal.some((waiter) => waiter.cancelled)) {
      this.queueNormal = this.queueNormal.filter((waiter) => !waiter.cancelled);
    }
  }

  private queueLength(): number {
    this.prune();
    return this.queueHigh.length + this.queueNormal.length;
  }

  private dequeue(): Waiter | undefined {
    return this.queueHigh.shift() ?? this.queueNormal.shift();
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;

    try {
      while (this.queueLength() > 0) {
        const penaltyLeft = this.penaltyUntil - Date.now();
        if (penaltyLeft > 0) {
          await sleep(penaltyLeft);
          continue;
        }

        this.refill();
        if (this.tokens < 1) {
          const waitMs = Math.ceil((1 - this.tokens) / this.refillPerMs);
          await sleep(Math.max(waitMs, MIN_TOKEN_WAIT_MS));
          continue;
        }

        // Take the waiter before spending the token: everything left may have
        // been cancelled while we were asleep, and a token spent on nobody is a
        // token the next real request has to wait for.
        const next = this.dequeue();
        if (!next) continue;

        this.tokens -= 1;
        next.resolve();
        if (this.minGapMs > 0) await sleep(this.minGapMs);
      }
    } finally {
      this.draining = false;
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** AniList: 30/min working ceiling (§4.1). */
export const anilistLimiter = RateLimiter.perMinute(30);
/** Jikan: conservative, and never in a tight loop (§4.2). */
export const jikanLimiter = RateLimiter.perMinute(30, 400);
/**
 * AnimeSchedule: the public endpoints are explicitly documented as having
 * stricter limits than the token-authenticated ones, and no number is
 * published - so this is deliberately timid.
 */
export const animeScheduleLimiter = RateLimiter.perMinute(20, 500);
