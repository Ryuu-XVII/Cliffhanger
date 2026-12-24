import { useIsFocused, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useRef } from 'react';
import {
  Pressable, StyleSheet, useWindowDimensions, View,
  type ListRenderItemInfo, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';

import { useDiscoverShelf, useGenres, useSeasonBrowse, type DiscoverShelfId } from '@/api/hooks';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { useOnline } from '@/api/useOnline';
import type { AniListMediaLite } from '@/api/anilist/types';
import { resolveTitle } from '@/data/titles';
import { MediaCard } from '@/features/catalogue/MediaCard';
import { openQuickAddForMedia } from '@/features/catalogue/quickAdd';
import { CoverflowItem } from '@/fx/Coverflow';
import { Enter, Stagger } from '@/motion';
import { picksTitle } from '@/features/home/components/PicksCard';
import { useDailyRecommendations } from '@/features/recommendations/dailyRecommendations';
import { pickReason } from '@/features/recommendations/pickReason';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Banner } from '@/ui/Banner';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Cover } from '@/ui/Cover';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { Glyph } from '@/ui/Icon';
import { PressableScale } from '@/ui/PressableScale';
import { Refreshable } from '@/ui/PullToRefresh';
import { Screen, TAB_CONTENT_END } from '@/ui/Screen';
import { Skeleton, SkeletonCard } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import { currentSeason, daysUntilSeason, seasonLabel } from '@/utils/season';
import { uniqueById } from '@/utils/uniqueById';
import type { DailyPick } from '../../supabase/functions/_shared/recommendations';

const SECTIONS = [
  'trending', 'season', 'dailyPicks', 'popularNow', 'topRated', 'topMovies', 'airingSoon', 'topManga', 'genres',
] as const;
type Section = (typeof SECTIONS)[number];
type RailId = DiscoverShelfId | 'season';
type RailOffsets = Partial<Record<RailId, number>>;

const SHELF_TITLES: Record<DiscoverShelfId, string> = {
  trending: 'Trending now',
  popularNow: 'Popular now',
  topRated: 'Top rated',
  topMovies: 'Top films',
  airingSoon: 'Airing soon',
  topManga: 'Manga',
};
const DEFAULT_GENRES = ['Action', 'Romance', 'Sci-Fi', 'Fantasy', 'Comedy', 'Drama', 'Slice of Life', 'Horror', 'Mecha'];
const RAIL_GAP = 12;
const RAIL_CARD = 124;
const MAX_RAIL_ITEMS = 15;
const MAX_PICKS = 5;
const keyForSection = (section: Section) => section;
const keyForMedia = (media: AniListMediaLite) => String(media.id);

export default function DiscoverScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const online = useOnline();
  const showAdult = useSettingsStore((state) => state.settings.showAdult);
  const railOffsets = useRef<RailOffsets>({});
  const { day, query: daily } = useDailyRecommendations(undefined, focused);
  const season = useMemo(() => currentSeason(), []);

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
    () => (seasonal.data ? uniqueById(seasonal.data.pages) : undefined),
    [seasonal.data],
  );

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const onRefresh = useCallback(
    () => Promise.all([...Object.values(shelves).map((shelf) => shelf.refetch()), seasonal.refetch(), daily.refetch()]),
    // The query objects are new each render; their refetch functions are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daily.refetch, seasonal.refetch],
  );

  const openShelf = useCallback(
    (shelf: RailId) => {
      if (shelf === 'season') {
        router.push({ pathname: '/season', params: { season: season.season, year: String(season.year) } });
      } else {
        router.push({ pathname: '/season', params: { shelf } });
      }
    },
    [router, season],
  );

  const railBatch = Math.ceil(width / (RAIL_CARD + RAIL_GAP)) + 1;
  const daysToStart = daysUntilSeason(season, new Date());

  function renderSection({ item }: ListRenderItemInfo<Section>) {
    if (item === 'dailyPicks') {
      const picks = daily.data?.picks ?? [];
      if (picks.length === 0) return null;
      return (
        <PicksPanel
          picks={picks.slice(0, MAX_PICKS)}
          onOpenAll={() => router.push({ pathname: '/recommendations', params: { day } })}
        />
      );
    }

    if (item === 'genres') {
      return (
        <View style={styles.section}>
          <SectionHeader title="Browse by genre" />
          <ChipGroup style={{ paddingHorizontal: spacing.gutter }}>
            {(genres.data ?? DEFAULT_GENRES).filter((genre) => showAdult || genre !== 'Hentai').slice(0, 18).map((genre) => (
              <Chip
                key={genre}
                label={genre}
                nativeFeedback
                haptic={false}
                onPress={() => router.push({ pathname: '/season', params: { genre } })}
              />
            ))}
          </ChipGroup>
        </View>
      );
    }

    if (item === 'season') {
      const failed = seasonal.isError && !seasonal.data;
      if (failed && !online) return null;
      return (
        <Rail
          shelf="season"
          title={
            daysToStart > 0
              ? `${seasonLabel(season)} starts in ${daysToStart} ${daysToStart === 1 ? 'day' : 'days'}`
              : seasonLabel(season)
          }
          hint={daysToStart > 0 ? 'Add shows now and episode 1 lands on Home when it airs.' : undefined}
          items={seasonalItems}
          isLoading={seasonal.isLoading}
          isError={failed}
          error={seasonal.error}
          refetch={seasonal.refetch}
          batchSize={railBatch}
          offsets={railOffsets.current}
          onSeeAll={openShelf}
        />
      );
    }

    const shelf = shelves[item];
    // A refresh that fails keeps showing what was already here.
    const failed = shelf.isError && !shelf.data;
    if (item === 'trending') {
      return (
        <View style={{ marginTop: 30, gap: 16 }}>
          <SectionHeader title={SHELF_TITLES.trending} actionLabel="See all" onAction={() => openShelf('trending')} />
          {failed ? (
            <ErrorState error={shelf.error} onRetry={() => void shelf.refetch()} compact />
          ) : (
            <TopThree items={shelf.data?.items.slice(0, 3)} width={width - spacing.gutter * 2} />
          )}
        </View>
      );
    }

    if (failed && !online) return null;
    return (
      <Rail
        shelf={item}
        title={SHELF_TITLES[item]}
        items={shelf.data?.items}
        isLoading={shelf.isLoading}
        isError={failed}
        error={shelf.error}
        refetch={shelf.refetch}
        batchSize={railBatch}
        offsets={railOffsets.current}
        onSeeAll={openShelf}
      />
    );
  }

  return (
    <Screen motion="tab">
      <ScreenHeader title="Discover" />
      <Refreshable onRefresh={onRefresh} scrollY={scrollY}>
        {(refresh) => (
      <Animated.FlatList
        data={SECTIONS}
        keyExtractor={keyForSection}
        renderItem={renderSection}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={3}
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...refresh}
        contentContainerStyle={{ paddingBottom: TAB_CONTENT_END }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            <Pressable
              onPress={() => router.push('/search')}
              accessibilityRole="search"
              accessibilityLabel="Search anime and manga"
              style={[styles.search, { backgroundColor: colors.surfaceContainerLow }]}
            >
              <Glyph name="search" size={24} color={colors.onSurface} />
              <Text variant="body" colour="onSurfaceVariant" style={{ flex: 1 }}>
                Search anime and manga
              </Text>
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { filters: '1' } })}
                hitSlop={14}
                accessibilityRole="button"
                accessibilityLabel="Open filters"
              >
                <Glyph name="sliders" size={24} color={colors.onSurface} />
              </Pressable>
            </Pressable>
            {!online ? (
              <Banner icon="cloud" message="You’re offline. Your library still works, but Discover needs a connection." />
            ) : null}
          </View>
        }
      />
        )}
      </Refreshable>
    </Screen>
  );
}

/** One big poster and two small ones: a ranking, so the numbers carry it. */
function TopThree({ items, width }: { items: AniListMediaLite[] | undefined; width: number }) {
  // 216 + 14 + 120 in the 350-wide Figma row.
  const big = Math.round((width - 14) * (216 / 336));
  const small = width - 14 - big;
  const bigHeight = Math.round(big * (316 / 216));
  const smallHeight = Math.round(small * (140 / 120));

  if (!items) {
    return (
      <View style={styles.topThree}>
        <Skeleton width={big} height={bigHeight} radius={18} animated={false} />
        <View style={{ gap: 42 }}>
          <Skeleton width={small} height={smallHeight} radius={radii.art} animated={false} />
          <Skeleton width={small} height={smallHeight} radius={radii.art} animated={false} />
        </View>
      </View>
    );
  }
  const [first, ...rest] = items;
  return (
    <View style={styles.topThree}>
      {first ? (
        <Enter from="left">
          <RankedPoster media={first} rank={1} width={big} height={bigHeight} large />
        </Enter>
      ) : null}
      <View style={{ gap: 12 }}>
        {rest.map((media, index) => (
          <Enter key={media.id} from="right" index={index + 1} step={120}>
            <RankedPoster media={media} rank={index + 2} width={small} height={smallHeight} />
          </Enter>
        ))}
      </View>
    </View>
  );
}

function RankedPoster({ media, rank, width, height, large = false }: {
  media: AniListMediaLite;
  rank: number;
  width: number;
  height: number;
  large?: boolean;
}) {
  const router = useRouter();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const title = resolveTitle(media.title, language);
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(media.id) } })}
      onLongPress={() => openQuickAddForMedia(media)}
      delayLongPress={280}
      accessibilityActions={[{ name: 'longpress', label: 'Add to a list' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openQuickAddForMedia(media);
      }}
      nativeFeedback
      haptic={false}
      radiusFrom={large ? 18 : radii.art}
      accessibilityLabel={`Number ${rank}. ${title}`}
      style={{ width, gap: 8 }}
    >
      <Cover
        uri={media.coverImage?.extraLarge ?? media.coverImage?.large ?? null}
        width={width}
        height={height}
        radius={large ? 18 : radii.art}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Text variant={large ? 'display' : 'displaySm'}>{rank}</Text>
        <Text variant={large ? 'row' : 'label'} numberOfLines={2} style={{ flex: 1 }}>{title}</Text>
      </View>
    </PressableScale>
  );
}

function PicksPanel({ picks, onOpenAll }: { picks: DailyPick[]; onOpenAll: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  return (
    <View style={[styles.picks, { backgroundColor: colors.surfaceContainerHigh }]}>
      <SectionHeader title={picksTitle(picks.length)} actionLabel="See all" onAction={onOpenAll} inset={false} />
      <Stagger from="right" step={80}>
      {picks.map((pick) => {
        const title = resolveTitle(pick.title, language);
        const reason = pickReason(pick, language);
        return (
          <Pressable
            key={pick.id}
            onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(pick.id) } })}
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${reason}`}
            style={({ pressed }) => [styles.pick, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Cover uri={pick.cover} width={48} height={68} radius={radii.DEFAULT} thumbnail />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="row" numberOfLines={1}>{title}</Text>
              <Text variant="small" colour="onSurfaceVariant" numberOfLines={2}>{reason}</Text>
            </View>
          </Pressable>
        );
      })}
      </Stagger>
    </View>
  );
}

const Rail = memo(function Rail({
  shelf, title, hint, items, isLoading, isError, error, refetch, batchSize, offsets, onSeeAll,
}: {
  shelf: RailId;
  title: string;
  hint?: string;
  items?: AniListMediaLite[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
  batchSize: number;
  offsets: RailOffsets;
  onSeeAll: (shelf: RailId) => void;
}) {
  const cards = useMemo(() => items?.slice(0, MAX_RAIL_ITEMS) ?? [], [items]);
  const savedOffset = useRef(offsets[shelf] ?? 0).current;
  const stride = RAIL_CARD + RAIL_GAP;
  const initialIndex = Math.min(cards.length - 1, Math.floor(savedOffset / stride));
  const { width } = useWindowDimensions();
  const scrollX = useSharedValue(savedOffset);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x;
  });
  const saveOffset = useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Retain a shelf position across virtualization without subscribing to each frame.
    offsets[shelf] = Math.max(0, nativeEvent.contentOffset.x);
  }, [offsets, shelf]);
  const renderCard = useCallback(
    ({ item, index }: ListRenderItemInfo<AniListMediaLite>) => (
      <CoverflowItem index={index} stride={stride} inset={spacing.gutter} scrollX={scrollX} viewport={width}>
        <MediaCard media={item} width={RAIL_CARD} thumbnail showMeta={false} />
      </CoverflowItem>
    ),
    [scrollX, stride, width],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<AniListMediaLite> | null | undefined, index: number) => ({
      length: RAIL_CARD,
      offset: spacing.gutter + index * stride,
      index,
    }),
    [stride],
  );

  return (
    <View style={styles.section}>
      <SectionHeader title={title} hint={hint} actionLabel="See all" onAction={() => onSeeAll(shelf)} />
      {isError ? (
        <ErrorState error={error} onRetry={() => refetch()} compact />
      ) : isLoading ? (
        <View style={styles.railPlaceholder}>
          {[0, 1, 2].map((index) => <SkeletonCard key={index} width={RAIL_CARD} animated={false} />)}
        </View>
      ) : (
        <Animated.FlatList
          horizontal
          onScroll={onScroll}
          scrollEventThrottle={16}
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
          contentContainerStyle={{ paddingHorizontal: spacing.gutter }}
        />
      )}
    </View>
  );
});

function RailSeparator() {
  return <View style={{ width: RAIL_GAP }} />;
}

const styles = StyleSheet.create({
  section: { marginTop: 32, gap: 14 },
  railPlaceholder: {
    flexDirection: 'row',
    gap: RAIL_GAP,
    paddingHorizontal: spacing.gutter,
    overflow: 'hidden',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    marginHorizontal: spacing.gutter,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radii.lg,
  },
  topThree: { flexDirection: 'row', gap: 14, paddingHorizontal: spacing.gutter },
  picks: {
    marginTop: 30,
    marginHorizontal: spacing.gutter,
    padding: 18,
    gap: 14,
    borderRadius: radii.xl,
  },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});

export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
