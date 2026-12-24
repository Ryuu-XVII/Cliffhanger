import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { AiringScheduleItem } from '@/api/anilist';
import { useAiringWindow } from '@/api/hooks';
import { isActiveEntry } from '@/data/models';
import { AiringRow } from '@/features/home/components/AiringRow';
import { JumpBackIn } from '@/features/home/components/JumpBackIn';
import { RosterCard } from '@/features/home/components/RosterCard';
import { UpgradePrompt } from '@/features/account/UpgradePrompt';
import { SyncBanner } from '@/features/library/components/SyncBanner';
import { useRecommendationInbox } from '@/features/recommendations/dailyRecommendations';
import { displayName, useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { spacing } from '@/theme/tokens';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { PullToRefresh } from '@/ui/PullToRefresh';
import { Screen, useTabBarClearance } from '@/ui/Screen';
import { SkeletonRow } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import { formatMastheadDate, greetingFor } from '@/utils/time';

/**
 * Home exists to answer one question in under a second: what do I watch next,
 * and can I log it without going anywhere? Everything else on this screen is
 * secondary to the +1 (F-05).
 */

// §12 caps how much we ask the airing API; a week matches the "airing soon" framing.
const AIRING_WINDOW_HOURS = 24 * 7;
const MAX_AIRING_ROWS = 6;

export default function HomeScreen() {
  const router = useRouter();
  const entries = useLibraryStore((state) => state.entries);
  const sync = useLibraryStore((state) => state.sync);
  const refreshSnapshot = useLibraryStore((state) => state.refreshSnapshot);
  const name = useAuthStore(displayName);
  const tabBarClearance = useTabBarClearance();
  const now = useMinuteClock();
  const inbox = useRecommendationInbox();

  const watching = useMemo(
    () =>
      Object.values(entries)
        .filter(isActiveEntry)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [entries],
  );

  const hero = watching[0] ?? null;
  const roster = hero ? watching.slice(1) : watching;

  const airingQuery = useAiringWindow(AIRING_WINDOW_HOURS);

  const trackedIds = useMemo(
    () =>
      new Set(
        Object.values(entries)
          .filter((entry) => isActiveEntry(entry) || entry.status === 'PLANNING')
          .map((entry) => entry.anilistId),
      ),
    [entries],
  );

  // Only surface airings for titles the user actually tracks - a generic
  // schedule is noise.
  const trackedAiring = useMemo(
    () =>
      (airingQuery.data ?? [])
        .filter((item) => item.media && trackedIds.has(item.media.id))
        .slice(0, MAX_AIRING_ROWS),
    [airingQuery.data, trackedIds],
  );

  /*
   * The airing query already carries the authoritative next-episode time and
   * episode count for these titles, and a library snapshot is otherwise frozen
   * at the moment the title was added. Folding it back in is what keeps the
   * library's "Airing date" sort meaningful instead of ordering by a timestamp
   * that went stale weeks ago. Only the fields this response actually knows are
   * written, so nothing richer gets blanked.
   */
  useEffect(() => {
    for (const item of airingQuery.data ?? []) {
      const media = item.media;
      if (!media || !entries[String(media.id)]) continue;
      refreshSnapshot(media.id, {
        nextAiringAt: item.airingAt,
        totalEpisodes: media.episodes ?? null,
        airingStatus: media.status ?? null,
      });
    }
  }, [airingQuery.data, entries, refreshSnapshot]);

  const onRefresh = useCallback(async () => {
    await Promise.all([sync(), airingQuery.refetch()]);
  }, [sync, airingQuery.refetch]);

  const progressById = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of Object.values(entries)) map.set(entry.anilistId, entry.progress);
    return map;
  }, [entries]);

  const allToday = trackedAiring.length > 0 &&
    trackedAiring.every((item) => new Date(item.airingAt * 1000).toDateString() === now.toDateString());
  const rawFirst = name.split(/[\s@]/)[0] || name;
  const firstName = rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1);

  return (
    <Screen motion="tab">
      <ScreenHeader
        overline={formatMastheadDate(now)}
        title={`${greetingFor(now)},\n${firstName}.`}
        onNotificationsPress={() => router.push('/notifications')}
        hasUnreadNotifications={inbox.items.some((item) => !item.read)}
        onAvatarPress={() => router.push('/(tabs)/profile')}
        avatarLabel={name}
      />

      <PullToRefresh
        onRefresh={onRefresh}
        contentContainerStyle={{ paddingBottom: tabBarClearance }}
        showsVerticalScrollIndicator={false}
      >
        <SyncBanner />
        <UpgradePrompt />

        <SectionHeader
          title="Daily picks"
          actionLabel="View picks"
          onAction={() => router.push('/recommendations')}
        />

        {hero ? (
          <JumpBackIn entry={hero} />
        ) : (
          <EmptyState
            icon="play-circle-outline"
            title="Nothing on the go"
            message="Find a series and add it to Watching. It will show up right here, one tap from logging."
            actionLabel="Find something"
            onAction={() => router.push('/search')}
          />
        )}

        <View style={{ marginTop: 34 }}>
          <SectionHeader
            title={allToday || trackedAiring.length === 0 ? 'Airing tonight' : 'Airing soon'}
            meta={
              trackedAiring.length > 0
                ? `${trackedAiring.length} episode${trackedAiring.length === 1 ? '' : 's'}`
                : undefined
            }
          />

          {renderAiringSection({
            isLoading: airingQuery.isLoading,
            isError: airingQuery.isError,
            error: airingQuery.error,
            onRetry: () => void airingQuery.refetch(),
            items: trackedAiring,
            hasHero: hero !== null,
            progressById,
            now,
          })}
        </View>

        {roster.length > 0 ? (
          <View style={{ marginTop: 34 }}>
            <SectionHeader
              title="Still on the go"
              actionLabel="See all"
              onAction={() => router.push('/(tabs)/library')}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.safeMargin, gap: 12 }}
              // A rail this short does not need virtualisation; keeping it a
              // ScrollView avoids the nested-list warning and the jank with it.
              removeClippedSubviews
            >
              {roster.map((entry) => (
                <RosterCard key={entry.anilistId} entry={entry} />
              ))}
            </ScrollView>
          </View>
        ) : null}

      </PullToRefresh>
    </Screen>
  );
}

function renderAiringSection(props: {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  items: AiringScheduleItem[];
  hasHero: boolean;
  progressById: Map<number, number>;
  now: Date;
}) {
  const { isLoading, isError, error, onRetry, items, hasHero, progressById, now } = props;

  if (isLoading) {
    return (
      <View style={{ paddingHorizontal: spacing.safeMargin }}>
        <SkeletonRow />
        <SkeletonRow />
      </View>
    );
  }

  if (isError) {
    return <ErrorState error={error} onRetry={onRetry} compact />;
  }

  if (items.length > 0) {
    return (
      <View style={{ paddingHorizontal: spacing.safeMargin }}>
        {items.map((item, index) => (
          <AiringRow
            key={`${item.id}:${item.episode}`}
            item={item}
            progress={item.media ? progressById.get(item.media.id) : undefined}
            isNext={index === 0}
            isLast={index === items.length - 1}
            now={now}
          />
        ))}
      </View>
    );
  }

  return (
    <Text variant="bodyMd" colour="onSurfaceVariant" style={{ paddingHorizontal: spacing.safeMargin }}>
      {hasHero
        ? 'No episodes scheduled for your list in the next week.'
        : 'Track an airing series to see countdowns here.'}
    </Text>
  );
}

/** Wall clock that ticks on the minute: drives the masthead and countdowns. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
