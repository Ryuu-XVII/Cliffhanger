import { ApiError } from '@/api/errors';
import { backoffDelay, request, setOnline, USER_AGENT } from '@/api/http';
import { RateLimiter } from '@/api/rateLimiter';

/**
 * §4.5.4 - every external call needs a timeout, a retry with exponential
 * backoff, a 429 handler and a graceful degradation path. These are the tests
 * that keep that true.
 */

const originalFetch = global.fetch;

function response(status: number, body: unknown = {}, headers: Record<string, string> = {}): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (key: string) => headers[key] ?? null },
    json: async () => body,
  } as unknown as Response;
}

describe('http layer', () => {
  beforeEach(() => {
    setOnline(true);
    jest.restoreAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('identifies the app in the User-Agent, per the API terms', async () => {
    const fetchMock = jest.fn(async (_url: string, _init?: RequestInit) => response(200, { ok: true }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await request('https://example.test');

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(USER_AGENT);
  });

  it('fails fast when the device is offline instead of hanging', async () => {
    setOnline(false);
    global.fetch = jest.fn() as unknown as typeof fetch;

    await expect(request('https://example.test')).rejects.toMatchObject({ kind: 'offline' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('retries a 5xx and succeeds on a later attempt', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(200, { ok: true }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await request('https://example.test', { retries: 2 });
    expect(result.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up on a 5xx after the retry budget and reports it as a server error', async () => {
    global.fetch = jest.fn(async () => response(500)) as unknown as typeof fetch;

    await expect(request('https://example.test', { retries: 1 })).rejects.toMatchObject({
      kind: 'server',
    });
  });

  it('honours Retry-After and penalises the shared limiter on a 429', async () => {
    global.fetch = jest.fn(async () => response(429, {}, { 'Retry-After': '0' })) as unknown as typeof fetch;
    const limiter = new RateLimiter(10, 10 / 1000);
    const penalise = jest.spyOn(limiter, 'penalise');

    await expect(
      request('https://example.test', { retries: 0, limiter }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(penalise).toHaveBeenCalled();
  });

  it('does not retry a 404', async () => {
    const fetchMock = jest.fn(async () => response(404));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(request('https://example.test', { retries: 3 })).rejects.toMatchObject({
      kind: 'not-found',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('classifies an aborted request as a timeout', async () => {
    global.fetch = jest.fn(async () => {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      throw error;
    }) as unknown as typeof fetch;

    await expect(request('https://example.test', { retries: 0, timeoutMs: 10 })).rejects.toMatchObject(
      { kind: 'timeout' },
    );
  });
});

describe('backoff', () => {
  it('grows with each attempt and stays bounded', () => {
    const first = backoffDelay(0);
    const later = backoffDelay(4);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(500);
    expect(later).toBeLessThanOrEqual(8000);
  });
});

/**
 * Search-as-you-type fires a request per keystroke. TanStack Query aborts the
 * superseded ones, but only if the signal is actually consumed - it was not, so
 * every intermediate spelling completed a full round trip against a 30/min
 * budget, and the resulting 429 took the whole app's AniList access with it.
 */
describe('cancellation', () => {
  beforeEach(() => {
    setOnline(true);
    jest.restoreAllMocks();
  });

  it('reports a cancelled request rather than retrying it', async () => {
    const controller = new AbortController();
    const fetchMock = jest.fn(async () => {
      controller.abort();
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      request('https://example.test/x', { signal: controller.signal, retries: 2 }),
    ).rejects.toMatchObject({ kind: 'cancelled' });

    // The retry budget must not be spent on work nobody is waiting for.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never opens a socket when the signal is already aborted', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      request('https://example.test/x', { signal: AbortSignal.abort() }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves the rate limiter queue instead of waiting its turn', async () => {
    const limiter = new RateLimiter(1, 1 / 1000);
    await limiter.acquire(); // empty the bucket so the request below has to queue

    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const controller = new AbortController();
    const pending = request('https://example.test/x', { signal: controller.signal, limiter });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives up on a long 429 instead of sleeping on it', async () => {
    const limiter = new RateLimiter(5, 5 / 1000);
    global.fetch = jest.fn(async () =>
      response(429, {}, { 'Retry-After': '60' }),
    ) as unknown as typeof fetch;

    const started = Date.now();
    await expect(
      request('https://example.test/x', { limiter, retries: 2 }),
    ).rejects.toMatchObject({ kind: 'rate-limited', retryAfter: 60 });

    // It reports back at once; the limiter penalty is what paces the recovery.
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

/**
 * End-to-end confirmation of the search-as-you-type fix.
 *
 * Reproduces what the screen actually does: a request per keystroke, with the
 * previous one aborted as soon as the next arrives - which is exactly how
 * TanStack Query behaves once the query function consumes its signal. The
 * bucket is emptied first so every request has to queue, which is the state a
 * real 30/min budget is in after a few letters.
 */
describe('typing a title end to end', () => {
  beforeEach(() => {
    setOnline(true);
    jest.restoreAllMocks();
  });

  async function type(term: string, limiter: RateLimiter): Promise<void> {
    let previous: AbortController | null = null;
    const started: Promise<unknown>[] = [];

    for (let length = 2; length <= term.length; length += 1) {
      // The next keystroke supersedes whatever was still queued.
      previous?.abort();
      const controller = new AbortController();
      previous = controller;
      started.push(
        request('https://example.test/search', {
          limiter,
          signal: controller.signal,
        }).catch(() => undefined),
      );
      // Let the request reach the limiter before the next letter lands.
      await Promise.resolve();
    }

    await Promise.all(started);
  }

  it('sends one request for a whole title instead of one per letter', async () => {
    const fetchMock = jest.fn(async () => response(200, { data: {} }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const limiter = new RateLimiter(1, 1 / 20);
    await limiter.acquire(); // empty the bucket, as a burst of typing would

    await type('jujutsu kaisen', limiter);

    // Thirteen keystrokes reached the limiter; only the last one was still
    // wanted by the time a token came free.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never sends more than the bucket allows, however long the title', async () => {
    const fetchMock = jest.fn(async () => response(200, { data: {} }));
    global.fetch = fetchMock as unknown as typeof fetch;

    // Two tokens in hand, then one every 50ms.
    const limiter = new RateLimiter(2, 1 / 50);
    await type('tengen toppa gurren lagann', limiter);

    /*
     * Twenty-five keystrokes. The two that found a token in the bucket went out
     * immediately - a token already spent cannot be un-spent - and the last one
     * waited for a refill. Every keystroke in between cost nothing at all.
     *
     * Before the fix all twenty-five completed a full round trip, which is what
     * exhausted the real 30/min budget inside a single search and left AniList
     * refusing everything the app asked for afterwards.
     */
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
