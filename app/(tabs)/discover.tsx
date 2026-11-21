import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useRef } from 'react';
import {
  FlatList, Pressable, StyleSheet, useWindowDimensions, View,
  type ListRenderItemInfo, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';

import { useDiscoverShelf, useGenres, useSeasonBrowse, type DiscoverShelfId } from '@/api/hooks';
import { useOnline } from '@/api/useOnline';
import type { AniListMediaLite } from '@/api/anilist/types';
import { MediaCard } from '@/features/catalogue/MediaCard';
import { SeasonTile } from '@/features/discover/components/SeasonTile';
import { MotionReveal } from '@/motion/MotionReveal';
import { displayName, useAuthStore } from '@/stores/authStore';
import { currentSeason, seasonLabel } from '@/utils/season';
import { hairline, radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip } from '@/ui/Chip';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { useRefreshControl } from '@/ui/PullToRefresh';
import { Screen, useTabBarClearance } from '@/ui/Screen';
import { Skeleton, SkeletonCard } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/States';
import { Glyph } from '@/ui/Icon';
import { Text } from '@/ui/Text';

const SECTIONS = [
  'trending', 'popularNow', 'season', 'topRated', 'topMovies', 'airingSoon', 'topManga', 'genres',
] as const;
type Section = (typeof SECTIONS)[number];
type RailOffsets = Partial<Record<DiscoverShelfId, number>>;

const SHELF_TITLES: Record<DiscoverShelfId, string> = {
  trending: 'Trending now',
  popularNow: 'Popular now',
  topRated: 'Top rated',
  topMovies: 'Top movies',
  airingSoon: 'Airing soon',
  topManga: 'Manga',
};
const DEFAULT_GENRES = ['Action', 'Romance', 'Sci-Fi', 'Fantasy', 'Comedy', 'Drama', 'Slice of Life', 'Horror', 'Mecha'];
const RAIL_GAP = spacing.sm + 4;
const MAX_RAIL_ITEMS = 15;
const SEASON_PREVIEW_TILES = 4;
const keyForSection = (section: Section) => section;
const keyForMedia = (media: AniListMediaLite) => String(media.id);

export default function DiscoverScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const clearance = useTabBarClearance();
  const name = useAuthStore(displayName);
  const online = useOnline();
  const railOffsets = useRef<RailOffsets>({});
  const season = useMemo(() => currentSeason(), []);
  const seasonName = seasonLabel(season);

  const shelves = {
    trending: useDiscoverShelf('trending'),
    popularNow: useDiscoverShelf('popularNow'),
    topRated: useDiscoverShelf('topRated'),
    topMovies: useDiscoverShelf('topMovies'),
    airingSoon: useDiscoverShelf('airingSoon'),
    topManga: useDiscoverShelf('topManga'),
  };
  const seasonal = useSeasonBrowse(season.season, season.year);
  const genres = useGenres();
  const seasonalItems = useMemo(
    () => seasonal.data?.pages.flatMap((page) => page.items).slice(0, SEASON_PREVIEW_TILES) ?? [],
    [seasonal.data],
  );

  const refreshControl = useRefreshControl(
    () => Promise.all([...Object.values(shelves).map((shelf) => shelf.refetch()), seasonal.refetch()]),
  );

  const openShelf = useCallback(
    (shelf: DiscoverShelfId) => router.push({ pathname: '/season', params: { shelf } }),
    [router],
  );

  const railCardWidth = Math.min(168, width * 0.42);
  const railBatch = Math.ceil(width / (railCardWidth + RAIL_GAP)) + 1;
  const seasonTileWidth = (width - spacing.gutter * 2 - spacing.sm) / 2;

  function renderSection({ item }: ListRenderItemInfo<Section>) {
    if (item === 'genres') {
      return (
        <View style={styles.section}>
          <SectionHeader title="Browse by genre" />
          <View style={styles.grid}>
            {(genres.data ?? DEFAULT_GENRES).slice(0, 18).map((genre) => (
              <Chip
                key={genre}
                label={genre}
                nativeFeedback
                haptic={false}
                onPress={() => router.push({ pathname: '/season', params: { genre } })}
              />
            ))}
          </View>
        </View>
      );
    }

    if (item === 'season') {
      if (seasonal.isError && !online) return null;
      return (
        <View style={styles.section}>
          <SectionHeader
            title={seasonName}
            actionLabel="See all"
            onAction={() => router.push({
              pathname: '/season',
              params: { season: season.season, year: String(season.year) },
            })}
          />
          {seasonal.isError ? (
            <ErrorState error={seasonal.error} onRetry={() => void seasonal.refetch()} compact />
          ) : (
            <View style={styles.grid}>
              {seasonal.isLoading
                ? Array.from({ length: SEASON_PREVIEW_TILES }, (_, index) => (
                    <Skeleton
                      key={index}
                      width={seasonTileWidth}
                      height={seasonTileWidth * 0.62 + spacing.xl * 2}
                      animated={false}
                    />
                  ))
                : seasonalItems.map((media) => (
                    <SeasonTile key={media.id} media={media} width={seasonTileWidth} />
                  ))}
            </View>
          )}
        </View>
      );
    }

    const shelf = shelves[item];
    if (shelf.isError && !online) return null;
    return (
      <Rail
        shelf={item}
        items={shelf.data?.items}
        isLoading={shelf.isLoading}
        isError={shelf.isError}
        error={shelf.error}
        refetch={shelf.refetch}
        cardWidth={railCardWidth}
        batchSize={railBatch}
        offsets={railOffsets.current}
        onSeeAll={openShelf}
      />
    );
  }

  return (
    <Screen motion="none">
      <MotionReveal active={focused} distance={4}>
        <ScreenHeader
          overline={seasonName}
          title="Discover"
          onAvatarPress={() => router.push('/(tabs)/profile')}
          avatarLabel={name}
        />
      </MotionReveal>
      <FlatList
        data={SECTIONS}
        keyExtractor={keyForSection}
        renderItem={renderSection}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={3}
        refreshControl={refreshControl}
        contentContainerStyle={{ paddingBottom: clearance }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <Pressable
              onPress={() => router.push('/search')}
              accessibilityRole="search"
              accessibilityLabel="Search titles"
              style={[styles.search, { backgroundColor: colors.surfaceContainerLow }]}
            >
              <Glyph name="search" size={20} color={colors.onSurfaceVariant} />
              <Text variant="bodyLg" colour="onSurfaceVariant" style={{ marginLeft: spacing.sm + 2 }}>
                Search titles...
              </Text>
            </Pressable>
            {!online ? (
              <View
                style={[styles.offline, {
                  backgroundColor: colors.surfaceContainerLow,
                  borderColor: colors.surfaceContainerHighest,
                }]}
                accessibilityLiveRegion="polite"
              >
                <Ionicons name="cloud-offline-outline" size={18} color={colors.onSurfaceVariant} />
                <Text variant="bodyMd" colour="onSurfaceVariant" style={{ flex: 1, marginLeft: spacing.sm }}>
                  You are offline. Your library still works - Discover needs a connection.
                </Text>
              </View>
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const Rail = memo(function Rail({
  shelf, items, isLoading, isError, error, refetch, cardWidth, batchSize, offsets, onSeeAll,
}: {
  shelf: DiscoverShelfId;
  items?: AniListMediaLite[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
  cardWidth: number;
  batchSize: number;
  offsets: RailOffsets;
  onSeeAll: (shelf: DiscoverShelfId) => void;
}) {
  const cards = useMemo(() => items?.slice(0, MAX_RAIL_ITEMS) ?? [], [items]);
  const savedOffset = useRef(offsets[shelf] ?? 0).current;
  const stride = cardWidth + RAIL_GAP;
  const initialIndex = Math.min(cards.length - 1, Math.floor(savedOffset / stride));
  const saveOffset = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Retain a shelf position across virtualization without subscribing to each frame.
    offsets[shelf] = Math.max(0, nativeEvent.contentOffset.x);
  }, [offsets, shelf]);
  const renderCard = useCallback(
    ({ item }: ListRenderItemInfo<AniListMediaLite>) => <MediaCard media={item} width={cardWidth} thumbnail />,
    [cardWidth],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<AniListMediaLite> | null | undefined, index: number) => ({
      length: cardWidth,
      offset: spacing.gutter + index * stride,
      index,
    }),
    [cardWidth, stride],
  );

  return (
    <View style={shelf === 'trending' ? undefined : styles.section}>
      <SectionHeader title={SHELF_TITLES[shelf]} actionLabel="See all" onAction={() => onSeeAll(shelf)} />
      {isError ? (
        <ErrorState error={error} onRetry={() => refetch()} compact />
      ) : isLoading ? (
        <View style={styles.railPlaceholder}>
          {[0, 1, 2].map((index) => <SkeletonCard key={index} width={cardWidth} animated={false} />)}
        </View>
      ) : (
        <FlatList
          horizontal
          data={cards}
          renderItem={renderCard}
          keyExtractor={keyForMedia}
          getItemLayout={getItemLayout}
          ItemSeparatorComponent={RailSeparator}
          initialNumToRender={batchSize}
          initialScrollIndex={initialIndex > 0 ? initialIndex : undefined}
          contentOffset={initialIndex >= 0 && savedOffset > 0 ? { x: savedOffset, y: 0 } : undefined}
          onScrollEndDrag={saveOffset}
          onMomentumScrollEnd={saveOffset}
          maxToRenderPerBatch={batchSize}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        />
      )}
    </View>
  );
});

function RailSeparator() {
  return <View style={styles.railGap} />;
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.gutter,
    gap: spacing.sm,
  },
  rail: { paddingHorizontal: spacing.gutter },
  railGap: { width: RAIL_GAP },
  railPlaceholder: {
    flexDirection: 'row',
    gap: RAIL_GAP,
    paddingHorizontal: spacing.gutter,
    overflow: 'hidden',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.gutter,
    marginBottom: spacing.xl,
    paddingHorizontal: spacing.md + 2,
    height: 56,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: hairline,
  },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.gutter,
    marginBottom: spacing.xl,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
});

export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
