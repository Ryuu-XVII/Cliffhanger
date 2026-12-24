import type { AniListSeason } from '@/api/anilist/types';

export const SEASONS: AniListSeason[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];

export const SEASON_LABELS: Record<AniListSeason, string> = {
  WINTER: 'Winter',
  SPRING: 'Spring',
  SUMMER: 'Summer',
  FALL: 'Fall',
};

export interface SeasonRef {
  season: AniListSeason;
  year: number;
}

export function currentSeason(date = new Date()): SeasonRef {
  const month = date.getMonth();
  const year = date.getFullYear();
  if (month <= 1 || month === 11) {
    // December belongs to the winter season of the following year.
    return { season: 'WINTER', year: month === 11 ? year + 1 : year };
  }
  if (month <= 4) return { season: 'SPRING', year };
  if (month <= 7) return { season: 'SUMMER', year };
  return { season: 'FALL', year };
}

export function nextSeason(ref: SeasonRef): SeasonRef {
  const index = SEASONS.indexOf(ref.season);
  const next = (index + 1) % SEASONS.length;
  return { season: SEASONS[next] as AniListSeason, year: next === 0 ? ref.year + 1 : ref.year };
}

export function previousSeason(ref: SeasonRef): SeasonRef {
  const index = SEASONS.indexOf(ref.season);
  const prev = (index + SEASONS.length - 1) % SEASONS.length;
  return {
    season: SEASONS[prev] as AniListSeason,
    year: prev === SEASONS.length - 1 ? ref.year - 1 : ref.year,
  };
}

export function seasonLabel(ref: SeasonRef): string {
  return `${SEASON_LABELS[ref.season]} ${ref.year}`;
}

/** Month each season's first broadcasts land in, a month after the season turns. */
const BROADCAST_MONTH: Record<AniListSeason, number> = { WINTER: 0, SPRING: 3, SUMMER: 6, FALL: 9 };

/** Whole days until a season's broadcasts begin; 0 once they have. */
export function daysUntilSeason(ref: SeasonRef, now: Date): number {
  const start = Date.UTC(ref.year, BROADCAST_MONTH[ref.season], 1);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((start - today) / 86_400_000));
}
