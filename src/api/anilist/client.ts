import { ApiError } from '../errors';
import { request } from '../http';
import { anilistLimiter, type RateLimitPriority } from '../rateLimiter';

/**
 * The only place an AniList network call is made. Components never import
 * this directly - they go through the hooks in src/api/anilist/index.ts (§3.3).
 */

export const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

interface GraphQLResponse<T> {
  data: T | null;
  errors?: Array<{ message: string; status?: number }>;
}

/** OAuth access token for the linked AniList account, injected by the auth layer. */
let accessToken: string | null = null;

export function setAniListToken(token: string | null): void {
  accessToken = token;
  // A fresh token deserves a fresh chance to be reported dead later.
  lastRejectedToken = null;
}

export function hasAniListToken(): boolean {
  return accessToken !== null;
}

/**
 * Called when AniList rejects the stored token, so the auth layer can erase it
 * from secure storage and tell the user the link dropped.
 *
 * A callback rather than a direct import: data/auth.ts already imports
 * setAniListToken from here, and importing it back would be a cycle.
 */
let onTokenRejected: (() => void) | null = null;

export function setAniListTokenRejectedHandler(handler: (() => void) | null): void {
  onTokenRejected = handler;
}

/**
 * The token most recently reported dead.
 *
 * Opening the app fires a handful of public queries at once - the airing
 * widget, every Discover shelf - so they all discover the same dead token
 * within milliseconds of each other. Without this they would each raise the
 * same "your link expired" notice.
 */
let lastRejectedToken: string | null = null;

function forgetRejectedToken(token: string): void {
  // Only clear if it is still the live one; a re-link may have landed meanwhile.
  if (accessToken === token) {
    accessToken = null;
  }
  if (lastRejectedToken === token) return;
  lastRejectedToken = token;
  onTokenRejected?.();
}

interface AniListRequestOptions {
  authenticated?: boolean;
  priority?: RateLimitPriority;
  /** Passed straight through so a superseded search leaves the queue. */
  signal?: AbortSignal;
}

/**
 * Every AniList call goes through here.
 *
 * Search, trending, the airing schedule and every other browse query are public
 * and need no credentials at all. The token is attached to them anyway, because
 * an authenticated read honours the account's own adult-content and title
 * preferences - which is a nicety, not a requirement.
 *
 * So a revoked or expired token must never be allowed to take the catalogue
 * down with it. It did: AniList answered 401 to *everything*, the home screen's
 * airing widget rendered "Sign in again - your linked account session expired",
 * and there was no way out of it from inside the app. A request that did not
 * ask to be authenticated now forgets the bad token and immediately retries
 * without it, so the worst a dead link can cost is the preferences.
 */
export async function anilistRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
  options: AniListRequestOptions = {},
): Promise<T> {
  /*
   * Captured once, and every decision below is made against this rather than
   * against the live `accessToken`.
   *
   * That distinction is the whole fix for concurrency. Half a dozen public
   * queries go out together on launch; when the first one comes back 401 it
   * clears the shared token, and the rest - still in flight - would then see
   * `accessToken === null`, conclude they had never sent one, and give up
   * instead of retrying. Which is precisely the screen full of failed shelves
   * this was meant to prevent.
   */
  const tokenUsed = accessToken;

  if (options.authenticated && !tokenUsed) {
    throw new ApiError('unauthorized', 'AniList account is not linked');
  }

  try {
    return await send<T>(query, variables, options, tokenUsed);
  } catch (error) {
    const tokenWasRejected =
      !options.authenticated &&
      tokenUsed !== null &&
      error instanceof ApiError &&
      error.kind === 'unauthorized';
    if (!tokenWasRejected) throw error;

    forgetRejectedToken(tokenUsed);
    return send<T>(query, variables, options, null);
  }
}

async function send<T>(
  query: string,
  variables: Record<string, unknown>,
  options: AniListRequestOptions,
  token: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await request(ANILIST_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    limiter: anilistLimiter,
    limiterPriority: options.priority,
    signal: options.signal,
  });

  let payload: GraphQLResponse<T>;
  try {
    payload = (await response.json()) as GraphQLResponse<T>;
  } catch (error) {
    throw new ApiError('unknown', 'AniList returned a malformed response', { cause: error });
  }

  if (payload.errors && payload.errors.length > 0) {
    const first = payload.errors[0];
    const message = first?.message ?? 'AniList error';
    const status = first?.status ?? null;
    if (status === 404 || /not found/i.test(message)) {
      throw new ApiError('not-found', message, { status });
    }
    // A dead token comes back as a plain 400, "Invalid token".
    if (status === 401 || status === 403 || /invalid token/i.test(message)) {
      throw new ApiError('unauthorized', message, { status });
    }
    if (status === 429) {
      throw new ApiError('rate-limited', message, { status });
    }
    throw new ApiError('server', message, { status });
  }

  if (payload.data === null || payload.data === undefined) {
    throw new ApiError('not-found', 'AniList returned no data');
  }

  return payload.data;
}
