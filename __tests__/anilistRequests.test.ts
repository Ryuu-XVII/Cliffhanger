import { cacheClear, cacheEvictExpired } from '@/api/cache';
import { kv } from '@/api/kv';
import { getMedia, hasAniListToken, searchMedia, setAniListToken } from '@/api/anilist';
import { airingWindow } from '@/utils/time';
import { uniqueById } from '@/utils/uniqueById';

const fetchMock = jest.fn();
const answer = (body: unknown, status = 200) => ({ status, headers: { get: () => null }, json: async () => body });
const sent = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body).variables;
const empty = { data: { Page: { media: [], pageInfo: { hasNextPage: false } } } };

beforeEach(() => {
  cacheClear();
  setAniListToken(null);
  fetchMock.mockReset().mockResolvedValue(answer(empty));
  global.fetch = fetchMock as unknown as typeof fetch;
});

it('includes both ends of a range, which AniList itself leaves out', async () => {
  await searchMedia({ query: '', type: 'ANIME', minEpisodes: 1, maxEpisodes: 12, yearFrom: 2016, yearTo: 2018, minScore: 80 });
  expect(sent()).toMatchObject({
    episodes_greater: 0, episodes_lesser: 13,
    startDate_greater: 20159999, startDate_lesser: 20190000, averageScore_greater: 80,
  });
  await searchMedia({ query: '', type: 'MANGA', minEpisodes: 500 });
  expect(sent(1)).toMatchObject({ chapters_greater: 499 });
  expect(sent(1).chapters_lesser).toBeUndefined();
});

it('drops a dead AniList link and carries on without it', async () => {
  setAniListToken('dead');
  fetchMock.mockResolvedValueOnce(answer({ data: null, errors: [{ message: 'Invalid token', status: 400 }] }, 400));
  await expect(searchMedia({ query: 'frieren', relax: false })).resolves.toMatchObject({ items: [] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(hasAniListToken()).toBe(false);
});

it('looks an airing show up again after an hour, and a finished one after a month', async () => {
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now');
  try {
    for (const [id, status, calls] of [[1, 'RELEASING', 2], [2, 'FINISHED', 1]] as const) {
      fetchMock.mockReset().mockResolvedValue(answer({ data: { Media: { id, status } } }));
      clock.mockReturnValue(now);
      await getMedia(id);
      clock.mockReturnValue(now + 61 * 60_000);
      await getMedia(id);
      expect(fetchMock).toHaveBeenCalledTimes(calls);
    }
  } finally {
    clock.mockRestore();
  }
});

it('shares one schedule within the hour and clears old ones out', () => {
  const start = Date.UTC(2026, 11, 24, 20, 0);
  expect(airingWindow(168, start + 60_000)).toEqual(airingWindow(168, start + 3_500_000));
  const old = Date.now() - 3 * 24 * 3_600_000;
  for (const key of ['cache:anilist:airing:1:2:1', 'cache:anilist:media:9']) {
    kv().set(key, JSON.stringify({ data: 1, fetchedAt: old, expiresAt: old + 1 }));
  }
  expect(cacheEvictExpired()).toBe(1);
  expect(kv().getString('cache:anilist:media:9')).toBeDefined();
});

it('shows a title once when it turns up on two pages', () => {
  expect(uniqueById([{ items: [{ id: 1 }, { id: 2 }] }, { items: [{ id: 2 }, { id: 3 }] }]).map(({ id }) => id)).toEqual([1, 2, 3]);
});
