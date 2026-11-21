import { RateLimiter } from '@/api/rateLimiter';

/**
 * The reported bug, tested through the whole real stack.
 *
 * Typing a title fired one AniList request per keystroke and nothing cancelled
 * the superseded ones, so a twelve-letter title spent the entire 30/min budget
 * on results nobody would ever read - and the 429 that followed took search
 * down for minutes.
 *
 * The existing coverage in http.test.ts exercises `request()` directly, which
 * means it would not notice if the AniList client stopped forwarding the
 * AbortSignal on its way down. That happened to be a live risk: the client was
 * refactored afterwards to retry public queries without a rejected token. So
 * this drives the real `searchMedia` and mocks nothing below `fetch`.
 */

jest.mock('@/api/rateLimiter', () => {
  const actual = jest.requireActual('@/api/rateLimiter');
  return {
    ...actual,
    // One token, refilled quickly enough for a test. The real limiter's 30-token
    // bucket would let a whole title through before queueing ever began, which
    // is the state the budget is *not* in after a couple of searches.
    anilistLimiter: new actual.RateLimiter(1, 1 / 20),
  };
});

const originalFetch = global.fetch;
let fetchMock: jest.Mock;

function page() {
  return {
    status: 200,
    ok: true,
    headers: { get: () => null },
    json: async () => ({
      data: { Page: { media: [], pageInfo: { hasNextPage: false } } },
    }),
  };
}

beforeEach(() => {
  jest.resetModules();
  fetchMock = jest.fn(async () => page());
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = originalFetch;
});

/** Types a title one letter at a time, superseding the previous lookup. */
async function type(term: string): Promise<void> {
  const { searchMedia } = require('@/api/anilist');
  const { setOnline } = require('@/api/http');
  setOnline(true);

  let previous: AbortController | null = null;
  const started: Promise<unknown>[] = [];

  for (let length = 2; length <= term.length; length += 1) {
    previous?.abort();
    const controller = new AbortController();
    previous = controller;
    started.push(
      searchMedia({
        query: term.slice(0, length),
        // Relaxation is off for the typeahead; a half-typed word matching
        // nothing must not fan out into more requests.
        relax: false,
        signal: controller.signal,
      }).catch(() => undefined),
    );
    await Promise.resolve();
  }

  await Promise.all(started);
}

describe('typing a title through the real search path', () => {
  it('reaches AniList once for a whole title, not once per letter', async () => {
    // Empty the bucket the way a couple of earlier searches would have.
    const { anilistLimiter } = require('@/api/rateLimiter');
    await (anilistLimiter as RateLimiter).acquire();

    await type('jujutsu kaisen');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends the token-free request the abandoned keystrokes never used', async () => {
    const { anilistLimiter } = require('@/api/rateLimiter');
    await (anilistLimiter as RateLimiter).acquire();

    await type('frieren');

    // Whatever did go out was the last thing typed, not the first.
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body) as {
      variables: { search: string };
    };
    expect(body.variables.search).toBe('frieren');
  });

  it('leaves the budget for the search that follows', async () => {
    const { anilistLimiter } = require('@/api/rateLimiter');
    await (anilistLimiter as RateLimiter).acquire();

    await type('tengen toppa gurren lagann');
    fetchMock.mockClear();

    const { searchMedia } = require('@/api/anilist');
    const started = Date.now();
    await searchMedia({ query: 'a completely different show', relax: false });

    // Straight through. Before the fix the bucket was long empty by here, which
    // is where AniList began answering 429 and search stopped working at all.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
