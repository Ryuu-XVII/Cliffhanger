import { act, renderHook } from '@testing-library/react-native';

import { useDailyDate } from '@/features/recommendations/dailyRecommendations';

jest.mock('@/data/supabase', () => ({ supabase: {}, supabaseConfigured: false }));

it('switches Daily Picks to the next date at local midnight while the screen stays open', async () => {
  jest.useFakeTimers();
  try {
    jest.setSystemTime(new Date(2026, 10, 23, 23, 59, 59, 500));
    const { result, unmount } = await renderHook(() => useDailyDate());
    expect(result.current).toBe('2026-11-23');
    await act(async () => { jest.advanceTimersByTime(499); });
    expect(result.current).toBe('2026-11-23');
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(result.current).toBe('2026-11-24');
    await unmount();
  } finally {
    jest.useRealTimers();
  }
});
