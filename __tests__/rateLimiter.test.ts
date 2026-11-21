import { RateLimiter } from '@/api/rateLimiter';

describe('rate limiter', () => {
  it('lets a burst through up to the bucket capacity', async () => {
    const limiter = new RateLimiter(3, 3 / 60000);
    const started = Date.now();
    await Promise.all([limiter.acquire(), limiter.acquire(), limiter.acquire()]);
    expect(Date.now() - started).toBeLessThan(200);
  });

  it('makes the next caller wait once the bucket is empty', async () => {
    const limiter = new RateLimiter(1, 1 / 100);
    await limiter.acquire();

    const started = Date.now();
    await limiter.acquire();
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });

  it('pauses everything after a 429 penalty', async () => {
    const limiter = new RateLimiter(5, 5 / 1000);
    limiter.penalise(0.2);

    const started = Date.now();
    await limiter.acquire();
    expect(Date.now() - started).toBeGreaterThanOrEqual(150);
  });

  it('serves a high-priority request ahead of already-queued normal ones', async () => {
    // Empty the bucket first so every acquire() below actually has to queue
    // and wait for a refill, which is what makes ordering observable.
    const limiter = new RateLimiter(1, 1 / 200);
    await limiter.acquire();

    const order: string[] = [];
    const normalA = limiter.acquire().then(() => order.push('normal-a'));
    const normalB = limiter.acquire().then(() => order.push('normal-b'));
    const high = limiter.acquire('high').then(() => order.push('high'));

    await Promise.all([normalA, normalB, high]);
    expect(order).toEqual(['high', 'normal-a', 'normal-b']);
  });
});

describe('cancellation', () => {
  /*
   * The bug this pins: search-as-you-type enqueued one request per keystroke
   * and nothing dropped the superseded ones, so a twelve-letter title spent the
   * whole minute's AniList budget on eleven results nobody would ever see - and
   * the 429 that followed took the rest of the app's requests down with it.
   */
  it('does not spend a token on an abandoned waiter', async () => {
    // One token every 100ms, bucket emptied up front, so each waiter that is
    // actually served costs one visible refill interval.
    const limiter = new RateLimiter(1, 1 / 100);
    await limiter.acquire();

    const dropped = new AbortController();
    const abandoned = limiter.acquire('normal', dropped.signal);
    const started = Date.now();
    const real = limiter.acquire();
    dropped.abort();

    await expect(abandoned).rejects.toThrow(/cancelled/i);
    await real;

    // Served after one refill, not two: the abandoned waiter cost nothing.
    expect(Date.now() - started).toBeLessThan(190);
  });

  it('refuses immediately when the signal is already aborted', async () => {
    const limiter = new RateLimiter(5, 5 / 1000);
    await expect(limiter.acquire('normal', AbortSignal.abort())).rejects.toThrow(/cancelled/i);
  });

  it('still serves the waiters that were not abandoned, in priority order', async () => {
    const limiter = new RateLimiter(1, 1 / 50);
    await limiter.acquire();

    const order: string[] = [];
    const dropped = new AbortController();
    const abandoned = limiter.acquire('normal', dropped.signal).catch(() => order.push('dropped'));
    const normal = limiter.acquire().then(() => order.push('normal'));
    const high = limiter.acquire('high').then(() => order.push('high'));
    dropped.abort();

    await Promise.all([abandoned, normal, high]);
    expect(order).toEqual(['dropped', 'high', 'normal']);
  });
});
