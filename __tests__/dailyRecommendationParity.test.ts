import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { createElement, type ReactNode } from 'react';

import { readJson, writeJson } from '@/api/kv';
import { useDailyRecommendations } from '@/features/recommendations/dailyRecommendations';
import { dailyDate, tasteSignature, type DailyPick } from '../supabase/functions/_shared/recommendations';

const mockUid = 'daily-test-account';
const mockEntries = {};
const mockFetchDay = jest.fn();

jest.mock('@/api/useOnline', () => ({ useOnline: () => true }));
jest.mock('@/data/supabase', () => ({
  supabase: {
    from: () => {
      let day: string;
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === 'day') day = value;
          return query;
        },
        abortSignal: () => query,
        maybeSingle: () => mockFetchDay(day),
      };
      return query;
    },
  },
}));
jest.mock('@/stores/authStore', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ uid: mockUid, user: { id: mockUid } }),
}));
jest.mock('@/stores/libraryStore', () => ({
  useLibraryStore: (select: (state: unknown) => unknown) => select({ uid: mockUid, entries: mockEntries }),
}));
jest.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (select: (state: unknown) => unknown) => select({ settings: { showAdult: false } }),
}));

const key = 'recommendations:lists:v1:' + mockUid;

function makePicks(start: number): DailyPick[] {
  return Array.from({ length: 5 }, (_, index) => ({
    id: start + index, title: { english: 'Title ' + (start + index), romaji: null, native: null },
    cover: null, adult: false, genres: [], availability: 'released', premiere: null, reason: { kind: 'trending' },
  }));
}

let queryClient: QueryClient;

function Wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: queryClient }, children);
}

beforeEach(() => {
  queryClient = new QueryClient();
  mockFetchDay.mockReset();
  writeJson(key, []);
});

afterEach(() => queryClient.clear());

it('shares one same-day query and replaces a conflicting cached preview with the list from the server', async () => {
  const day = dailyDate();
  const preview = makePicks(1);
  const published = makePicks(11);
  writeJson(key, [{ day, picks: preview, inputSignature: tasteSignature([], false) }]);
  mockFetchDay.mockResolvedValue({ data: { picks: published }, error: null });

  const { result, unmount } = await renderHook(() => ({
    discover: useDailyRecommendations(),
    notification: useDailyRecommendations(day),
  }), { wrapper: Wrapper });

  await waitFor(() => {
    expect(result.current.discover.query.data?.picks).toEqual(published);
    expect(result.current.notification.query.data?.picks).toEqual(published);
  });
  expect(mockFetchDay.mock.calls).toEqual([[day]]);
  expect(readJson(key)).toEqual([{ day, picks: published, source: 'server' }]);
  await unmount();
});

it('keeps older notifications tied to their published date', async () => {
  const day = dailyDate();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const older = dailyDate(yesterday);
  const todaysPicks = makePicks(1);
  const earlierPicks = makePicks(31);
  mockFetchDay.mockImplementation(async (requested: string) => ({
    data: { picks: requested === older ? earlierPicks : todaysPicks },
    error: null,
  }));

  const { result, unmount } = await renderHook(() => ({
    discover: useDailyRecommendations(),
    notification: useDailyRecommendations(older),
  }), { wrapper: Wrapper });

  await waitFor(() => {
    expect(result.current.discover.query.data?.picks).toEqual(todaysPicks);
    expect(result.current.notification.query.data?.picks).toEqual(earlierPicks);
  });
  expect(result.current.discover.day).toBe(day);
  expect(result.current.notification.day).toBe(older);
  await unmount();
});
