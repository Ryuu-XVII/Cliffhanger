import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View, type LayoutRectangle } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAiringInfo, useMalStats, useMedia } from '@/api/hooks';
import { mergeStreamingSources, streamingOptions } from '@/api/streaming';
import { STATUS_LABELS, type ListStatus } from '@/data/models';
import { formatScore } from '@/data/score';
import { resolveAlternateTitle, resolveTitle } from '@/data/titles';
import { airingLabel, formatLabel, toSnapshot } from '@/data/transforms';
import { openQuickAddForEntry, openQuickAddForMedia } from '@/features/catalogue/quickAdd';
import { airsWhen, availableUnits, bulkAction, bulkLabel, loggable, nextEpisodeState } from '@/features/progress/nextEpisode';
import { LogButton } from '@/features/progress/LogButton';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { AiringPanel } from '@/features/title/components/AiringPanel';
import { EpisodeGrid } from '@/features/title/components/EpisodeGrid';
import {
  CharactersRail,
  RecommendationsRail,
  RelationsRail,
  StaffRail,
  StreamingRow,
} from '@/features/title/components/Rails';
import { Synopsis } from '@/features/title/components/Synopsis';
import { HeroCover } from '@/features/title/hero';
import { RollingNumber } from '@/fx/RollingNumber';
import { DepthLayer, FoilCard } from '@/fx/tilt';
import { Enter, haptics, Stagger } from '@/motion';
import { totalUnits, unitNoun, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, IconButton } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Cover } from '@/ui/Cover';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { MetaRow } from '@/ui/Row';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import { formatFuzzyDate } from '@/utils/time';

/** Banner and cover placement from the 390-wide Figma frame. */
const BANNER_HEIGHT = 236;
const COVER = { width: 130, height: 184, top: 146 };
const MAX_THEMES = 4;

/**
 * F-02. The screen renders from the library snapshot the instant it opens - so
 * an offline user still sees cover, title and progress - then fills in the full
 * AniList payload when it arrives.
 */
export default function TitleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const anilistId = Number(id);
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const focused = useIsFocused();
  const bannerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: Math.max(0, scrollY.value) * 0.45 },
      { scale: 1 + Math.max(0, scrollY.value) / 900 },
    ],
  }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [BANNER_HEIGHT - 110, BANNER_HEIGHT - 60], [0, 1], 'clamp'),
  }));

  const settings = useSettingsStore((state) => state.settings);
  const entry = useLibraryStore((state) => state.entries[String(anilistId)] ?? null);
  const add = useLibraryStore((state) => state.add);
  const setStatus = useLibraryStore((state) => state.setStatus);
  const update = useLibraryStore((state) => state.update);
  const refreshSnapshot = useLibraryStore((state) => state.refreshSnapshot);
  const { logEpisode, logMany } = useProgressActions();

  const media = useMedia(Number.isFinite(anilistId) ? anilistId : null);
  const mal = useMalStats(media.data?.idMal ?? entry?.malId ?? null);
  // AnimeSchedule is looked up by AniList id, so no title matching (§4.6).
  const airing = useAiringInfo(Number.isFinite(anilistId) ? anilistId : null);

  /*
   * The snapshot stored with a library entry is a point-in-time copy, so a
   * series added while it was still airing keeps whatever it had then - most
   * damagingly `totalEpisodes: null`, which means progress never auto-completes
   * and the progress bar never appears. Opening the detail screen is the moment
   * the real numbers are in hand, so it is the natural place to reconcile.
   *
   * Guarded on placeholder data: the lite cache used to paint this screen
   * instantly is a partial record, and writing it back would overwrite good
   * fields with undefined ones.
   */
  useEffect(() => {
    if (!entry || !media.data || media.isPlaceholderData) return;
    refreshSnapshot(anilistId, toSnapshot(media.data));
  }, [entry, media.data, media.isPlaceholderData, anilistId, refreshSnapshot]);

  const [heroRect, setHeroRect] = useState<LayoutRectangle | null>(null);
  const coverRef = useRef<View>(null);

  const measureHero = useCallback(() => {
    coverRef.current?.measureInWindow((x, y, w, h) => {
      if (w <= 0 || h <= 0) return;
      setHeroRect((previous) => {
        // Bail out when nothing moved. A fresh object every layout pass would
        // re-render, re-fire onLayout, and measure again - a loop that
        // produced a real device ANR the first time this screen shipped.
        if (
          previous &&
          previous.x === x &&
          previous.y === y &&
          previous.width === w &&
          previous.height === h
        ) {
          return previous;
        }
        return { x, y, width: w, height: h };
      });
    });
  }, []);

  const title = useMemo(
    () => resolveTitle(media.data?.title ?? entry?.snapshot.title, settings.titleLanguage),
    [media.data, entry, settings.titleLanguage],
  );
  const alternate = resolveAlternateTitle(
    media.data?.title ?? entry?.snapshot.title,
    settings.titleLanguage,
  );

  const coverUri =
    media.data?.coverImage?.extraLarge ??
    media.data?.coverImage?.large ??
    entry?.snapshot.coverImage ??
    null;
  const bannerUri = media.data?.bannerImage ?? entry?.snapshot.bannerImage ?? coverUri;

  const nextAiring = media.data?.nextAiringEpisode ?? null;
  const isManga = (media.data?.type ?? entry?.mediaType) === 'MANGA';

  const streaming = useMemo(
    () =>
      mergeStreamingSources(
        streamingOptions(media.data?.externalLinks, settings.streamingRegion),
        airing.data?.streams ?? [],
        settings.streamingRegion,
      ),
    [media.data?.externalLinks, airing.data?.streams, settings.streamingRegion],
  );

  const recommendations = useMemo(
    () =>
      (media.data?.recommendations?.edges ?? [])
        .map((edge) => edge.node?.mediaRecommendation)
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [media.data?.recommendations],
  );

  const mainStudio = media.data?.studios?.edges?.find((edge) => edge.isMain)?.node.name ?? null;

  const addToLibrary = useCallback(
    (status: ListStatus) => {
      if (!media.data) {
        toast.error('Still loading this title. Try again in a second.');
        return;
      }
      if (entry) {
        setStatus(anilistId, status);
        toast.show(`Moved to ${STATUS_LABELS[status].toLowerCase()}`, 'success');
      } else {
        const created = add(media.data, status);
        // Fill in the AniList id cross-reference for Jikan lookups (§4.6).
        update(created.anilistId, { malId: media.data.idMal ?? null, snapshot: toSnapshot(media.data) });
        toast.show(`Added to ${STATUS_LABELS[status].toLowerCase()}`, 'success');
      }
    },
    [media.data, entry, anilistId, add, setStatus, update],
  );

  if (!Number.isFinite(anilistId)) {
    return (
      <Screen motion="fade">
        <ScreenHeader title="Series details" showBack />
        <ErrorState error={new Error('Bad id')} />
      </Screen>
    );
  }

  if (media.isError && !entry) {
    return (
      <Screen motion="fade">
        <ScreenHeader title="Series details" showBack />
        <ErrorState error={media.error} onRetry={() => void media.refetch()} />
      </Screen>
    );
  }

  const themes = (media.data?.tags ?? [])
    .filter((tag) => !tag.isMediaSpoiler && !tag.isGeneralSpoiler)
    .slice(0, MAX_THEMES)
    .map((tag) => tag.name);
  const facts: Array<[value: string, label: string]> = [];
  if (media.data?.averageScore) facts.push([String(media.data.averageScore), 'AniList']);
  if (entry && entry.score !== null) facts.push([formatScore(entry.score, settings.scoreFormat), 'Your score']);
  const year = media.data?.seasonYear ?? media.data?.startDate?.year;
  if (year) facts.push([String(year), 'Aired']);

  const nowSeconds = Math.floor(Date.now() / 1000);
  const next = entry
    ? nextEpisodeState(
        entry,
        nextAiring ? { episode: nextAiring.episode, airingAt: nextAiring.airingAt } : undefined,
        nowSeconds,
      )
    : null;

  const total = entry
    ? totalUnits(entry)
    : (isManga ? media.data?.chapters : media.data?.episodes) ?? null;
  const bulk = bulkAction(
    entry?.progress ?? 0,
    availableUnits({
      status: media.data?.status ?? entry?.snapshot.airingStatus,
      total,
      nextEpisode: nextAiring?.episode,
    }),
    total,
  );

  function renderProgressAction() {
    if (!entry || !next) return null;
    if (next.kind === 'ready') {
      return (
        <LogButton
          noun={unitNoun(entry)}
          next={next.episode}
          available={loggable(
            entry,
            nextAiring ? { episode: nextAiring.episode, airingAt: nextAiring.airingAt } : undefined,
          )}
          onLog={(count) => logEpisode(entry.anilistId, count)}
          style={{ flex: 1 }}
        />
      );
    }
    return (
      <Button
        variant="secondary"
        label={
          next.kind === 'done'
            ? 'All logged'
            : `Airs ${airsWhen(next.airingAt, new Date(nowSeconds * 1000))}`
        }
        disabled
        onPress={() => undefined}
        style={{ flex: 1 }}
      />
    );
  }

  return (
    <Screen motion="fade">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      >
        <View style={{ height: COVER.top + COVER.height }}>
          <View style={{ height: BANNER_HEIGHT, width, overflow: 'hidden' }}>
            <Animated.View style={[{ height: BANNER_HEIGHT, width }, bannerStyle]}>
              <DepthLayer active={focused}>
                <Cover uri={bannerUri} radius={0} accessibilityLabel={`${title} banner`} />
              </DepthLayer>
            </Animated.View>
          </View>
          {/* The ground-coloured edge lifts the cover off the banner. */}
          <View style={{ position: 'absolute', left: spacing.gutter - 5, top: COVER.top - 5 }}>
          <FoilCard width={COVER.width + 10} height={COVER.height + 10} radius={radii.lg + 5}>
          <View
            style={{
              padding: 5,
              borderRadius: radii.lg + 5,
              backgroundColor: colors.background,
            }}
          >
            <View ref={coverRef} collapsable={false} onLayout={measureHero}>
              <Cover
                uri={coverUri}
                width={COVER.width}
                height={COVER.height}
                radius={radii.lg}
                accessibilityLabel={`${title} cover art`}
              />
            </View>
          </View>
          </FoilCard>
          </View>
          <View style={{ position: 'absolute', left: 172, right: spacing.gutter, top: 258, flexDirection: 'row', gap: 22 }}>
            {facts.map(([value, label], index) => (
              <View key={label} accessible accessibilityLabel={`${label} ${value}`}>
                {/^\d+(\.\d+)?$/.test(value)
                  ? <RollingNumber variant="displaySm" value={value} delay={200 + index * 140} />
                  : <Text variant="displaySm">{value}</Text>}
                <Text variant="small" colour="onSurfaceVariant">{label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 20, gap: 4 }}>
          <Enter from="left" delay={140}>
            <Text variant="display" accessibilityRole="header">{title}</Text>
          </Enter>
          {alternate ? (
            <Text variant="body" colour="onSurfaceVariant" numberOfLines={2}>{alternate}</Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 14 }}>
            {entry ? (
              <>
                {renderProgressAction()}
                <Button
                  variant="secondary"
                  label={STATUS_LABELS[entry.status]}
                  accessibilityHint="Changes the list this title is in"
                  onPress={() => openQuickAddForEntry(entry)}
                />
              </>
            ) : (
              <>
                <Button
                  label={isManga ? 'Start reading' : 'Start watching'}
                  onPress={() => addToLibrary('WATCHING')}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="secondary"
                  label={isManga ? 'Plan to read' : 'Plan to watch'}
                  onPress={() => addToLibrary('PLANNING')}
                />
              </>
            )}
          </View>
          {bulk ? (
            <Button
              variant="secondary"
              icon="check"
              label={bulkLabel(bulk, isManga)}
              fullWidth
              onPress={() => {
                haptics.tick();
                logMany(media.data ?? anilistId, bulk);
              }}
              style={{ marginTop: 6 }}
            />
          ) : null}
        </View>

        <AiringPanel nextAiring={nextAiring} info={airing.data} />

        <EpisodeGrid
          entry={entry}
          totalEpisodes={
            isManga
              ? media.data?.chapters ?? entry?.snapshot.totalChapters ?? null
              : media.data?.episodes ?? entry?.snapshot.totalEpisodes ?? null
          }
          schedule={media.data?.airingSchedule?.nodes}
          mediaType={isManga ? 'MANGA' : 'ANIME'}
          onRequireEntry={() => addToLibrary('WATCHING')}
        />

        {media.isLoading && !media.data ? (
          <View style={{ paddingHorizontal: spacing.gutter, marginTop: 30, gap: 8 }}>
            <Skeleton height={18} />
            <Skeleton height={18} />
            <Skeleton height={18} width="70%" />
          </View>
        ) : (
          <Stagger delay={120} step={90}>
            <View style={{ marginTop: 30, gap: 16 }}>
              <Synopsis description={media.data?.description} />
              <ChipGroup style={{ paddingHorizontal: spacing.gutter }}>
                {(media.data?.genres ?? entry?.snapshot.genres ?? []).slice(0, 5).map((genre) => (
                  <Chip
                    key={genre}
                    label={genre}
                    onPress={() => router.push({ pathname: '/season', params: { genre } })}
                  />
                ))}
              </ChipGroup>
            </View>

            <StreamingRow options={streaming} />

            <View style={{ paddingHorizontal: spacing.gutter, marginTop: 30, gap: 10 }}>
              <SectionHeader title="Details" inset={false} />
              <MetaRow label="Format" value={formatLabel(media.data?.format ?? entry?.snapshot.format)} />
              {mainStudio ? <MetaRow label="Studio" value={mainStudio} /> : null}
              <MetaRow label="Aired" value={formatFuzzyDate(media.data?.startDate)} />
              <MetaRow label="Status" value={airingLabel(media.data?.status)} />
              {media.data?.duration ? <MetaRow label="Runtime" value={`${media.data.duration} min`} /> : null}
              {mal.data?.score ? (
                <MetaRow
                  label="MyAnimeList"
                  value={`${mal.data.score.toFixed(2)}${mal.data.rank ? `, ranked ${mal.data.rank}` : ''}`}
                />
              ) : null}
              {themes.length > 0 ? <MetaRow label="Themes" value={themes.join(', ')} /> : null}
            </View>

            <CharactersRail edges={media.data?.characters?.edges} />
            <StaffRail edges={media.data?.staff?.edges} />
            <RelationsRail edges={media.data?.relations?.edges} />
            <RecommendationsRail items={recommendations} />
          </Stagger>
        )}
      </Animated.ScrollView>

      {/* Fades in once the banner has gone, so nothing runs under the clock. */}
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: insets.top + 6 + 44 + 10,
            backgroundColor: colors.background,
          },
          barStyle,
        ]}
      />

      {/* Fixed, so the way back is never scrolled off. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: spacing.gutter,
          right: spacing.gutter,
          top: insets.top + 6,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <IconButton icon="back" accessibilityLabel="Go back" onPress={() => router.back()} />
        {entry ? (
          <IconButton
            icon="more"
            accessibilityLabel="Edit entry"
            onPress={() => router.push({ pathname: '/entry/[id]', params: { id: String(anilistId) } })}
          />
        ) : media.data ? (
          <IconButton icon="more" accessibilityLabel="Add to a list" onPress={() => openQuickAddForMedia(media.data!)} />
        ) : null}
      </View>

      {heroRect ? (
        <HeroCover
          anilistId={anilistId}
          uri={coverUri}
          target={heroRect}
          radius={radii.lg}
          accessibilityLabel={title + ' cover art'}
        />
      ) : null}
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
