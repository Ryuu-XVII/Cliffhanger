import type { AiringScheduleItem } from '@/api/anilist';
import type { LibraryEntry } from '@/data/models';
import { groupByDay } from '@/features/home/week';
import {
  airsWhen,
  homeEpisodeLine,
  indexUpcoming,
  loggable,
  nextEpisodeLine,
  nextEpisodeState,
} from '@/features/progress/nextEpisode';
import { chargeDelay } from '@/features/progress/charge';
import { completionsByMonth } from '@/features/stats/compute';
import { pageOf } from '@/features/title/episodePages';
import { ledgeShape } from '@/ui/ledgeShape';
import { daysUntilSeason } from '@/utils/season';
import { airingCountdown, dayAndTimeLabel } from '@/utils/time';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
/** Thursday 24 December 2026, 20:14 local. */
const NOW = new Date(2026, 11, 24, 20, 14);

function entry(progress: number, total: number | null, over: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    anilistId: 1, malId: null, mediaType: 'ANIME', status: 'WATCHING', progress, score: null,
    rewatches: 0, notes: '', startedAt: null, completedAt: null, updatedAt: 0, customListIds: [],
    notify: null, private: false,
    snapshot: {
      title: { romaji: 'A', english: 'A', native: 'A' }, coverImage: null, bannerImage: null,
      totalEpisodes: total, format: 'TV', airingStatus: null, genres: [], averageScore: null,
    },
    ...over,
  };
}

describe('nextEpisodeState', () => {
  const tonight = seconds(new Date(2026, 11, 24, 22, 30));

  it('waits when the next episode to log is the one about to air', () => {
    expect(nextEpisodeState(entry(8, 12), { episode: 9, airingAt: tonight }, seconds(NOW)))
      .toEqual({ kind: 'waiting', episode: 9, airingAt: tonight });
  });

  it('is ready when there are aired episodes still to watch', () => {
    expect(nextEpisodeState(entry(5, 12), { episode: 9, airingAt: tonight }, seconds(NOW)))
      .toEqual({ kind: 'ready', episode: 6 });
  });

  it('becomes ready the moment the broadcast time passes', () => {
    expect(nextEpisodeState(entry(8, 12), { episode: 9, airingAt: tonight }, tonight))
      .toEqual({ kind: 'ready', episode: 9 });
  });

  it('is ready without schedule data, and done at the end', () => {
    expect(nextEpisodeState(entry(3, null), undefined, seconds(NOW))).toEqual({ kind: 'ready', episode: 4 });
    expect(nextEpisodeState(entry(12, 12), undefined, seconds(NOW))).toEqual({ kind: 'done' });
  });
});

describe('episode copy', () => {
  it('names the day the way a person would', () => {
    expect(airsWhen(seconds(new Date(2026, 11, 24, 22, 30)), NOW)).toBe('tonight');
    expect(airsWhen(seconds(new Date(2026, 11, 25, 9, 0)), NOW)).toBe('tomorrow');
    expect(airsWhen(seconds(new Date(2026, 11, 27, 9, 0)), NOW)).toMatch(/^on /);
  });

  it('counts progress in the library and leads with the next one on Home', () => {
    const ready = { kind: 'ready', episode: 20 } as const;
    expect(nextEpisodeLine(entry(19, 28), ready, NOW)).toBe('19 of 28 watched');
    expect(homeEpisodeLine(entry(19, 28), ready, NOW)).toBe('Episode 20 is out');
    expect(nextEpisodeLine(entry(1, null), ready, NOW)).toBe('1 episode watched');
  });

  it('counts chapters as read', () => {
    const manga = entry(4, null, { mediaType: 'MANGA' });
    expect(nextEpisodeLine(manga, { kind: 'ready', episode: 5 }, NOW)).toBe('4 chapters read');
  });

  it('counts down only on the day itself', () => {
    expect(airingCountdown(seconds(new Date(2026, 11, 24, 22, 30)), NOW)).toBe('in 2 h 16 min');
    expect(airingCountdown(seconds(new Date(2026, 11, 24, 20, 44)), NOW)).toBe('in 30 min');
    expect(airingCountdown(seconds(new Date(2026, 11, 26, 20, 0)), NOW)).toBe('');
  });

  it('titles Home by day and time', () => {
    expect(dayAndTimeLabel(NOW)).toBe('Thursday night');
    expect(dayAndTimeLabel(new Date(2026, 11, 25, 9, 0))).toBe('Friday morning');
  });
});

describe('the week', () => {
  const item = (id: number, media: number, episode: number, date: Date) =>
    ({ id, episode, airingAt: seconds(date), media: { id: media } }) as unknown as AiringScheduleItem;

  it('buckets by local day, sorted by time, and drops what falls outside', () => {
    const days = groupByDay([
      item(1, 1, 9, new Date(2026, 11, 24, 23, 45)),
      item(2, 2, 3, new Date(2026, 11, 24, 22, 30)),
      item(3, 3, 1, new Date(2026, 11, 30, 10, 0)),
      item(4, 4, 1, new Date(2026, 11, 31, 10, 0)),
    ], NOW);
    expect(days).toHaveLength(7);
    expect(days[0]?.items.map((entry) => entry.id)).toEqual([2, 1]);
    expect(days[6]?.items.map((entry) => entry.id)).toEqual([3]);
  });

  it('keeps the earliest broadcast per title', () => {
    const map = indexUpcoming([
      item(1, 7, 10, new Date(2026, 11, 30, 10, 0)),
      item(2, 7, 9, new Date(2026, 11, 25, 10, 0)),
    ]);
    expect(map.get(7)?.episode).toBe(9);
  });
});

describe('ledgeShape', () => {
  it('is one block per episode when they fit', () => {
    expect(ledgeShape(7, 13)).toEqual({ blocks: 13, done: 7, hasNext: true });
  });

  it('never looks finished early, or unstarted late, on a long series', () => {
    expect(ledgeShape(1099, 1100)).toEqual({ blocks: 28, done: 27, hasNext: true });
    expect(ledgeShape(1, 1100)).toEqual({ blocks: 28, done: 1, hasNext: true });
  });

  it('hangs nothing once complete, and always hangs something with no known end', () => {
    expect(ledgeShape(12, 12)).toEqual({ blocks: 12, done: 12, hasNext: false });
    expect(ledgeShape(400, null)).toEqual({ blocks: 12, done: 11, hasNext: true });
    expect(ledgeShape(0, null)).toEqual({ blocks: 1, done: 0, hasNext: true });
  });
});

describe('episode grid pages', () => {
  it('opens on the page holding the next episode', () => {
    expect(pageOf(20, 28)).toBe(0);
    expect(pageOf(29, 1100)).toBe(1);
    expect(pageOf(1101, 1100)).toBe(39);
  });
});

describe('daysUntilSeason', () => {
  it('counts to the first month of broadcasts and stops at zero', () => {
    expect(daysUntilSeason({ season: 'WINTER', year: 2027 }, NOW)).toBe(8);
    expect(daysUntilSeason({ season: 'WINTER', year: 2027 }, new Date(2027, 1, 3))).toBe(0);
  });
});

describe('completionsByMonth', () => {
  it('counts only titles completed that year', () => {
    const months = completionsByMonth([
      entry(12, 12, { status: 'COMPLETED', completedAt: new Date(2026, 2, 4).getTime() }),
      entry(12, 12, { status: 'COMPLETED', completedAt: new Date(2026, 2, 28).getTime() }),
      entry(12, 12, { status: 'COMPLETED', completedAt: new Date(2025, 2, 4).getTime() }),
      entry(12, 12, { status: 'REWATCHING', completedAt: new Date(2026, 5, 1).getTime() }),
      entry(12, 12, { status: 'COMPLETED', completedAt: null }),
    ], 2026);
    expect(months[2]).toBe(2);
    expect(months.reduce((sum, count) => sum + count, 0)).toBe(2);
  });
});

describe('holding the log button', () => {
  it('can only charge as far as what is out', () => {
    expect(loggable(entry(5, 12), { episode: 9, airingAt: 0 })).toBe(3);
    expect(loggable(entry(5, 12), undefined)).toBe(7);
    expect(loggable(entry(5, null), undefined)).toBe(1);
    expect(loggable(entry(5, null), { episode: 9, airingAt: 0 })).toBe(3);
    expect(loggable(entry(5, 12), { episode: 25, airingAt: 0 })).toBe(7);
    expect(loggable(entry(5, null, { mediaType: 'MANGA' }), undefined)).toBe(50);
    expect(loggable(entry(9, 12), { episode: 9, airingAt: 0 })).toBe(1);
  });

  it('starts slow enough to stop on two and then speeds up', () => {
    expect(chargeDelay(1)).toBeGreaterThan(350);
    expect(chargeDelay(10)).toBeLessThan(100);
    expect(chargeDelay(500)).toBe(85);
  });
});
