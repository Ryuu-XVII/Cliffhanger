/**
 * One error vocabulary for the whole API layer, so every screen can render a
 * failure state that says what went wrong and how to fix it (§7).
 */
export type ApiErrorKind =
  | 'offline'
  | 'timeout'
  | 'rate-limited'
  | 'not-found'
  | 'server'
  | 'unauthorized'
  /** The caller abandoned the request - a superseded keystroke, usually. */
  | 'cancelled'
  | 'unknown';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  /** Seconds the caller should wait before retrying, when the server said so. */
  readonly retryAfter: number | null;

  constructor(
    kind: ApiErrorKind,
    message: string,
    options?: { status?: number | null; retryAfter?: number | null; cause?: unknown },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = options?.status ?? null;
    this.retryAfter = options?.retryAfter ?? null;
  }
}

/** User-facing copy: plain verbs, says what to do next (§10). */
export function describeError(error: unknown): { title: string; detail: string; retryable: boolean } {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'offline':
        return {
          title: 'No connection',
          detail: 'Your library still works offline. Reconnect to load new titles.',
          retryable: true,
        };
      case 'timeout':
        return {
          title: 'That took too long',
          detail: 'The server did not answer in time. Try again.',
          retryable: true,
        };
      case 'rate-limited':
        return {
          title: 'Slow down a moment',
          detail: 'AniList is limiting requests. Wait a few seconds and retry.',
          retryable: true,
        };
      case 'not-found':
        return {
          title: 'Not found',
          detail: 'This title is no longer in the AniList catalogue.',
          retryable: false,
        };
      case 'unauthorized':
        /*
         * Retryable on purpose. This used to render a dead end - a message with
         * no button - and it was reachable from the home screen's airing widget
         * whenever a linked AniList token went stale, because the token was
         * attached to public requests too. The client now drops a rejected
         * token and retries anonymously, so a retry here genuinely succeeds
         * rather than repeating the same failure.
         */
        return {
          title: 'That needs reconnecting',
          detail:
            'Your AniList link expired. Browsing still works - reconnect it in Account settings to sync again.',
          retryable: true,
        };
      case 'server':
        return {
          title: 'AniList is having trouble',
          detail: 'The service returned an error. Try again shortly.',
          retryable: true,
        };
      case 'cancelled':
        // Nobody should ever see this: it means a newer request replaced this
        // one, and the newer one owns the screen.
        return {
          title: 'Cancelled',
          detail: 'That request was replaced by a newer one.',
          retryable: false,
        };
      case 'unknown':
      default:
        break;
    }
  }
  return {
    title: 'Something broke',
    detail: 'We could not load this. Try again.',
    retryable: true,
  };
}
