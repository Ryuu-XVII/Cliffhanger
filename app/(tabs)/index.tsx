import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';

import { useMediaByIds } from '@/api/hooks';
import { isActiveEntry, type LibraryEntry } from '@/data/models';
import { toSnapshot } from '@/data/transforms';
import { UpgradePrompt } from '@/features/account/UpgradePrompt';
import { AiringWeek } from '@/features/home/components/AiringWeek';
import { EmptyHome } from '@/features/home/components/EmptyHome';
import { PicksCard } from '@/features/home/components/PicksCard';
import { UpNext } from '@/features/home/components/UpNext';
import { SeriesRow } from '@/features/library/components/SeriesRow';
import { SyncBanner } from '@/features/library/components/SyncBanner';
import { loggable, nextEpisodeState, useUpcomingEpisodes } from '@/features/progress/nextEpisode';
import { Enter } from '@/motion';
import { useRecommendationInbox } from '@/features/recommendations/dailyRecommendations';
import { displayName, useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { spacing } from '@/theme/tokens';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { PullToRefresh } from '@/ui/PullToRefresh';
import { Screen, TAB_CONTENT_END } from '@/ui/Screen';
import { SkeletonRow } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import { dayAndTimeLabel } from '@/utils/time';
import { useMinuteClock } from '@/utils/useMinuteClock';

/**
 * Home exists to answer one question in under a second: what do I watch next,
 * and can I log it without going anywhere? Everything else on this screen is
 * secondary to that (F-05).
 */
const MAX_ALSO_WATCHING = 5;

export default function HomeScreen() {
  const router = useRouter();
  const entries = useLibraryStore((state) => state.entries);
  const sync = useLibraryStore((state) => state.sync);
  const refreshSnapshot = useLibraryStore((state) => state.refreshSnapshot);
  const name = useAuthStore(displayName);
  const inbox = useRecommendationInbox();
  const now = useMinuteClock();
  const scrollY = useSharedValue(0);
  const nowSeconds = Math.floor(now.getTime() / 1000);

  const watching = useMemo(
    () => Object.values(entries).filter(isActiveEntry).sort((a, b) => b.updatedAt - a.updatedAt),
    [entries],
  );
  const hero = watching[0] ?? null;
  const others = watching.slice(1);

  const { query: airingQuery, upcoming } = useUpcomingEpisodes();
  const stateOf = (entry: LibraryEntry) =>
    nextEpisodeState(entry, upcoming.get(entry.anilistId), nowSeconds);

  // Only surface airings for titles the user actually tracks - a generic
  // schedule is noise.
  const trackedAiring = useMemo(
    () => (airingQuery.data ?? []).filter((item) => {
      const entry = item.media ? entries[String(item.media.id)] : undefined;
      return entry !== undefined && (isActiveEntry(entry) || entry.status === 'PLANNING');
    }),
    [airingQuery.data, entries],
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
        ...(media.episodes ? { totalEpisodes: media.episodes } : null),
        airingStatus: media.status ?? null,
      });
    }
  }, [airingQuery.data, entries, refreshSnapshot]);

  // AniList fills in many episode counts only when a show ends, by which time it
  // has left the airing window above. Without the count, progress has no cap.
  const unknownLength = useMemo(
    () => Object.values(entries)
      .filter((entry) => entry.mediaType !== 'MANGA' && !entry.snapshot.totalEpisodes)
      .map((entry) => entry.anilistId)
      .sort((a, b) => a - b),
    [entries],
  );
  const { data: lengths, refetch: refetchLengths } = useMediaByIds(unknownLength);
  useEffect(() => {
    for (const media of lengths ?? []) {
      if (media.episodes) refreshSnapshot(media.id, toSnapshot(media));
    }
  }, [lengths, refreshSnapshot]);

  const onRefresh = useCallback(async () => {
    await Promise.all([
      sync(),
      airingQuery.refetch(),
      unknownLength.length > 0 ? refetchLengths() : null,
    ]);
  }, [sync, airingQuery.refetch, refetchLengths, unknownLength.length]);

  return (
    <Screen motion="tab">
      <ScreenHeader
        size="medium"
        title={dayAndTimeLabel(now)}
        onNotificationsPress={() => router.push('/notifications')}
        hasUnreadNotifications={inbox.items.some((item) => !item.read)}
        onAvatarPress={() => router.push('/(tabs)/profile')}
        avatarLabel={name}
      />

      <PullToRefresh
        onRefresh={onRefresh}
        scrollY={scrollY}
        contentContainerStyle={{ paddingBottom: TAB_CONTENT_END }}
        showsVerticalScrollIndicator={false}
      >
        <SyncBanner />
        <UpgradePrompt />

        {hero ? (
          <UpNext entry={hero} state={stateOf(hero)} now={now} scrollY={scrollY} available={loggable(hero, upcoming.get(hero.anilistId))} />
        ) : (
          <EmptyHome onFind={() => router.push('/search')} />
        )}

        {hero || trackedAiring.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader title="Airing this week" />
            {airingQuery.isLoading ? (
              <View style={{ paddingHorizontal: spacing.gutter }}>
                <SkeletonRow />
              </View>
            ) : airingQuery.isError ? (
              <ErrorState error={airingQuery.error} onRetry={() => void airingQuery.refetch()} compact />
            ) : trackedAiring.length > 0 ? (
              <AiringWeek items={trackedAiring} now={now} />
            ) : (
              <Text variant="body" colour="onSurfaceVariant" style={{ paddingHorizontal: spacing.gutter }}>
                Nothing on your lists airs in the next seven days.
              </Text>
            )}
          </View>
        ) : null}

        {others.length > 0 ? (
          <View style={[styles.section, { gap: 18 }]}>
            <SectionHeader
              title="Also watching"
              actionLabel={`All ${watching.length}`}
              onAction={() => router.push('/(tabs)/library')}
            />
            <View style={{ paddingHorizontal: spacing.gutter, gap: 18 }}>
              {others.slice(0, MAX_ALSO_WATCHING).map((entry, index) => (
                <Enter key={entry.anilistId} index={index} delay={240} from="right">
                <SeriesRow entry={entry} state={stateOf(entry)} now={now} placement="home" />
                </Enter>
              ))}
            </View>
          </View>
        ) : null}

        <PicksCard />
      </PullToRefresh>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 36, gap: 14 },
});

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
