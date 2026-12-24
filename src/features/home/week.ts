import type { AiringScheduleItem } from '@/api/anilist';

const DAYS = 7;

export interface AiringDay {
  key: string;
  date: Date;
  items: AiringScheduleItem[];
}

/** Buckets a schedule into the next seven local calendar days, today first. */
export function groupByDay(items: AiringScheduleItem[], now: Date): AiringDay[] {
  const days = Array.from({ length: DAYS }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return { key: date.toDateString(), date, items: [] as AiringScheduleItem[] };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));
  for (const item of items) {
    byKey.get(new Date(item.airingAt * 1000).toDateString())?.items.push(item);
  }
  for (const day of days) day.items.sort((a, b) => a.airingAt - b.airingAt);
  return days;
}
