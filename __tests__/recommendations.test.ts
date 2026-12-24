import {
  anchorIds, discoveryGenres, rankDailyPicks, tasteSignature, type Candidate, type TasteEntry,
} from '../supabase/functions/_shared/recommendations';

const now = Date.parse('2026-11-21T09:00:00Z');
const title = (id: number) => ({ english: 'Anime ' + id, romaji: null, native: null });

function media(id: number, status = 'FINISHED', genres = ['Action']): Candidate {
  return {
    id, title: title(id), status, genres, format: 'TV', coverImage: null,
    averageScore: 80, popularity: 5_000, isAdult: false, startDate: null,
  };
}

function entry(id: number, status: string, genres: string[], score: number | null = null): TasteEntry {
  return {
    anilistId: id, mediaType: 'ANIME', status, progress: status === 'PLANNING' ? 0 : 8,
    score, rewatches: 0, updatedAt: now,
    snapshot: { title: title(id), genres, format: 'TV' },
  };
}

const inputs = { day: '2026-11-21', now, showAdult: false, entries: [], related: [], recentIds: [] };

it('makes five distinct picks and reserves places for upcoming premieres and watchable titles', () => {
  const catalogue = [
    media(1), media(1), media(2, 'RELEASING'), media(3), media(4), media(5), media(6),
    media(7, 'NOT_YET_RELEASED'), media(8, 'NOT_YET_RELEASED'),
  ];
  const picks = rankDailyPicks({ ...inputs, catalogue });
  expect(new Set(picks.map(({ id }) => id)).size).toBe(5);
  expect(picks.filter(({ availability }) => availability === 'upcoming')).toHaveLength(2);
  expect(picks.filter(({ availability }) => availability !== 'upcoming')).toHaveLength(3);
  expect(rankDailyPicks({ ...inputs, catalogue: [...catalogue].reverse() })).toEqual(picks);
});

it('prioritizes planned titles, highly rated entries and sequels while avoiding the already watched and adult titles', () => {
  const entries = [
    entry(1, 'COMPLETED', ['Action'], 99), entry(2, 'WATCHING', ['Action'], 90),
    entry(3, 'DROPPED', ['Horror'], 15), entry(4, 'PLANNING', ['Action']),
    entry(5, 'ON_HOLD', ['Action']), entry(6, 'REWATCHING', ['Action'], 90),
  ];
  const catalogue = [
    ...entries.map(({ anilistId }) => media(anilistId)),
    { ...media(7), isAdult: true, averageScore: 100 },
    media(8, 'NOT_YET_RELEASED'), media(9, 'NOT_YET_RELEASED'),
    media(10, 'CANCELLED'), media(11), media(12),
  ];
  const related = [{ from: 1, media: media(13, 'NOT_YET_RELEASED'), sequel: true }];
  const picks = rankDailyPicks({ ...inputs, entries, catalogue, related });
  expect(picks.find(({ id }) => id === 4)?.reason.kind).toBe('planned');
  expect(picks.find(({ id }) => id === 13)?.reason).toEqual({ kind: 'sequel', title: title(1) });
  expect(picks.every(({ id }) => ![1, 2, 3, 5, 6, 7, 10].includes(id))).toBe(true);
  expect(anchorIds(entries, now)).toEqual(expect.arrayContaining([1, 2, 6]));
  expect(anchorIds(entries, now)).toContain(3);
});

const theme = (name: string) => ({ name, rank: 95, isAdult: false, isGeneralSpoiler: false, isMediaSpoiler: false });

it('changes the same day when an anime moves from Watch Later to Watching and learns from the new status', () => {
  const anniversary = { ...media(1), tags: [theme('Found Family')] };
  const spinOff = { ...media(2), tags: [theme('Found Family')], averageScore: 75 };
  const catalogue = [anniversary, spinOff, ...[3, 4, 5, 6, 7, 8].map((id) => media(id))];
  const planned = entry(1, 'PLANNING', ['Action']);
  const watching = { ...planned, status: 'WATCHING', progress: 6, score: 94 };
  const before = rankDailyPicks({ ...inputs, catalogue, entries: [planned] });
  const after = rankDailyPicks({ ...inputs, catalogue, entries: [watching] });
  expect(before[0]?.id).toBe(1);
  expect(after.some((pick) => pick.id === 1)).toBe(false);
  expect(after.find((pick) => pick.id === 2)?.reason).toEqual({ kind: 'theme', theme: 'Found Family' });
  expect(tasteSignature([planned], false)).not.toBe(tasteSignature([watching], false));
  expect(tasteSignature([watching], false)).toBe(tasteSignature([{ ...watching, updatedAt: now + 3000 }], false));
});

it('raises themes from favorite titles and discounts similar anime when the anchor gets dropped', () => {
  const source = { ...media(1, 'FINISHED', ['Fantasy']), tags: [theme('Urban Fantasy')] };
  const match = { ...media(2, 'FINISHED', ['Fantasy']), tags: [theme('Urban Fantasy')], averageScore: 95 };
  const catalogue = [match, ...[3, 4, 5, 6, 7, 8].map((id) => media(id, 'FINISHED', ['Fantasy']))];
  const anchors = { anchorMedia: [source], related: [{ from: 1, media: match, sequel: false, votes: 42 }] };
  const liked = rankDailyPicks({ ...inputs, ...anchors, catalogue, entries: [entry(1, 'COMPLETED', ['Fantasy'], 98)] });
  const dropped = rankDailyPicks({ ...inputs, ...anchors, catalogue, entries: [entry(1, 'DROPPED', ['Fantasy'], 25)] });
  expect(liked[0]?.id).toBe(2);
  expect(dropped.some((pick) => pick.id === 2)).toBe(false);
});

it('looks for titles in a newly saved niche and keeps dropped genres out of targeted discovery', () => {
  const upcomingInterest = entry(25, 'PLANNING', ['Sports']);
  const disliked = entry(26, 'DROPPED', ['Horror'], 18);
  const liked = entry(27, 'COMPLETED', ['Fantasy'], 89);
  expect(discoveryGenres([upcomingInterest, disliked, liked], now)).toEqual(['Fantasy', 'Sports']);
  expect(discoveryGenres([disliked], now)).toEqual([]);
});

it('uses negative feedback and rotates past recently recommended titles', () => {
  const catalogue = [media(1), media(2), media(3), media(4), media(5), media(6), media(7, 'FINISHED', ['Horror'])];
  const entries = [entry(90, 'COMPLETED', ['Action'], 96), entry(91, 'DROPPED', ['Horror'], 10)];
  const picks = rankDailyPicks({ ...inputs, catalogue, entries, recentIds: [1] });
  expect(picks.map(({ id }) => id).sort()).toEqual([2, 3, 4, 5, 6]);
});
