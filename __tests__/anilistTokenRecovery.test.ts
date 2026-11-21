import * as client from '@/api/anilist/client';
import { ApiError, describeError } from '@/api/errors';

/**
 * A stale AniList link used to take the whole catalogue down.
 *
 * Search, trending and the airing schedule are public queries that need no
 * credentials, but the token was attached to them anyway so an authenticated
 * read would honour the account's title and adult-content preferences. When
 * AniList revoked that token it answered 401 to *everything*, and the home
 * screen rendered "Sign in again - your linked account session expired" over
 * its airing widget, with no button and no way out. Signing out did not help,
 * because sign-out erased the stored copy and left the one the API client held
 * in memory.
 */

const mockRequest = jest.fn();

jest.mock('@/api/http', () => ({
  request: (...args: unknown[]) => mockRequest(...args),
}));
jest.mock('@/api/rateLimiter', () => ({ anilistLimiter: {} }));

function ok(data: unknown) {
  return { json: async () => ({ data }) };
}

function unauthorized() {
  return Promise.reject(new ApiError('unauthorized', 'Not authorised', { status: 401 }));
}

function authHeaderOf(call: unknown[]): string | undefined {
  const options = call[1] as { headers?: Record<string, string> };
  return options.headers?.Authorization;
}

/*
 * One module registry, deliberately. jest.isolateModules would give the client
 * its own copy of @/api/errors, and the `instanceof ApiError` check inside it
 * would then never match the errors this file constructs. The token is module
 * state, so each test sets it explicitly instead.
 */
beforeEach(() => {
  mockRequest.mockReset();
  client.setAniListToken(null);
  client.setAniListTokenRejectedHandler(null);
});

describe('a rejected token never breaks public data', () => {
  it('retries a public query without the token and succeeds', async () => {
    client.setAniListToken('dead-token');

    mockRequest.mockImplementationOnce(unauthorized).mockResolvedValueOnce(ok({ Page: { media: [] } }));

    await expect(client.anilistRequest('query {}')).resolves.toEqual({ Page: { media: [] } });

    expect(mockRequest).toHaveBeenCalledTimes(2);
    expect(authHeaderOf(mockRequest.mock.calls[0])).toBe('Bearer dead-token');
    // The retry carries no credentials at all, which is all a browse query ever
    // needed.
    expect(authHeaderOf(mockRequest.mock.calls[1])).toBeUndefined();
  });

  it('forgets the token so nothing else keeps sending it', async () => {
    client.setAniListToken('dead-token');
    mockRequest.mockImplementationOnce(unauthorized).mockResolvedValueOnce(ok({}));

    await client.anilistRequest('query {}');

    expect(client.hasAniListToken()).toBe(false);
  });

  it('tells the app so the link can be erased from storage too', async () => {
    const onRejected = jest.fn();
    client.setAniListToken('dead-token');
    client.setAniListTokenRejectedHandler(onRejected);
    mockRequest.mockImplementationOnce(unauthorized).mockResolvedValueOnce(ok({}));

    await client.anilistRequest('query {}');

    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('does not retry a call that genuinely needed the account', async () => {
    // Saving to someone's AniList list without credentials is meaningless, so
    // this one has to surface rather than silently do nothing.
    client.setAniListToken('dead-token');
    mockRequest.mockImplementationOnce(unauthorized);

    await expect(
      client.anilistRequest('mutation {}', {}, { authenticated: true }),
    ).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('leaves an unrelated failure alone', async () => {
    client.setAniListToken('good-token');
    mockRequest.mockImplementationOnce(() =>
      Promise.reject(new ApiError('server', 'Upstream error 500', { status: 500 })),
    );

    await expect(client.anilistRequest('query {}')).rejects.toMatchObject({ kind: 'server' });
    expect(client.hasAniListToken()).toBe(true);
  });

  it('does not loop when the anonymous retry also fails', async () => {
    client.setAniListToken('dead-token');
    mockRequest.mockImplementation(unauthorized);

    await expect(client.anilistRequest('query {}')).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });
});

describe('the unauthorized state offers a way out', () => {
  it('is retryable, not a dead end with no button', () => {
    const described = describeError(new ApiError('unauthorized', 'Not authorised'));
    expect(described.retryable).toBe(true);
  });

  it('says browsing still works rather than demanding a sign-in', () => {
    const described = describeError(new ApiError('unauthorized', 'Not authorised'));
    expect(described.detail).toMatch(/browsing still works/i);
  });
});

describe('the whole screen recovers, not just the first request', () => {
  /*
   * The reported failure. Opening the app fires the airing widget and every
   * Discover shelf at once, so they all meet the same dead token together.
   * Deciding whether to retry by reading the shared token meant the first
   * rejection cleared it and every other in-flight request then concluded it
   * had never sent one - and gave up.
   */
  it('retries every concurrent public query, not only the one that got there first', async () => {
    client.setAniListToken('dead-token');

    mockRequest.mockImplementation(async (_url: string, options: { headers?: Record<string, string> }) =>
      options.headers?.Authorization ? unauthorized() : ok({ Page: { media: [] } }),
    );

    const screen = await Promise.all([
      client.anilistRequest('query airing {}'),
      client.anilistRequest('query trending {}'),
      client.anilistRequest('query popular {}'),
      client.anilistRequest('query topRated {}'),
      client.anilistRequest('query movies {}'),
      client.anilistRequest('query manga {}'),
    ]);

    expect(screen).toHaveLength(6);
    for (const section of screen) expect(section).toEqual({ Page: { media: [] } });
    // Six rejected attempts, six anonymous retries.
    expect(mockRequest).toHaveBeenCalledTimes(12);
  });

  it('raises the expired-link notice once, not once per shelf', async () => {
    const onRejected = jest.fn();
    client.setAniListToken('dead-token');
    client.setAniListTokenRejectedHandler(onRejected);

    mockRequest.mockImplementation(async (_url: string, options: { headers?: Record<string, string> }) =>
      options.headers?.Authorization ? unauthorized() : ok({}),
    );

    await Promise.all([
      client.anilistRequest('query a {}'),
      client.anilistRequest('query b {}'),
      client.anilistRequest('query c {}'),
    ]);

    expect(onRejected).toHaveBeenCalledTimes(1);
  });

  it('reports a second failure after the account is relinked', async () => {
    const onRejected = jest.fn();
    client.setAniListTokenRejectedHandler(onRejected);
    mockRequest.mockImplementation(async (_url: string, options: { headers?: Record<string, string> }) =>
      options.headers?.Authorization ? unauthorized() : ok({}),
    );

    client.setAniListToken('first-token');
    await client.anilistRequest('query {}');

    // Reconnecting hands over a new token; if that one dies too, the user needs
    // telling again rather than being silently unlinked.
    client.setAniListToken('second-token');
    await client.anilistRequest('query {}');

    expect(onRejected).toHaveBeenCalledTimes(2);
  });
});
