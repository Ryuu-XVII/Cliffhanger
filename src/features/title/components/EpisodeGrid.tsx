import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import type { AniListAiringSchedule } from '@/api/anilist/types';
import type { LibraryEntry } from '@/data/models';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { PAGE, pageOf } from '@/features/title/episodePages';
import { haptics, spring, useReducedMotion } from '@/motion';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDate } from '@/utils/time';
import { Chip } from '@/ui/Chip';
import { SectionHeader } from '@/ui/Header';
import { Text } from '@/ui/Text';

const COLUMNS = 7;
const GAP = 6;
const CELL_HEIGHT = 44;

/**
 * Every episode as a block: watched ones are solid, the next one is knocked
 * loose in yellow. Tapping any block sets progress to it - far faster than
 * tapping +1 nine times after a binge.
 */
export function EpisodeGrid({
  entry,
  totalEpisodes,
  schedule,
  onRequireEntry,
  mediaType = 'ANIME',
}: {
  entry: LibraryEntry | null;
  totalEpisodes: number | null;
  schedule: AniListAiringSchedule[] | null | undefined;
  /** Called when the user taps an episode on a title not yet in the library. */
  onRequireEntry: () => void;
  mediaType?: 'ANIME' | 'MANGA';
}) {
  const { width } = useWindowDimensions();
  const { setEpisode } = useProgressActions();
  const [picked, setPicked] = useState<number | null>(null);

  const airedAt = useMemo(() => {
    const map = new Map<number, number>();
    for (const node of schedule ?? []) map.set(node.episode, node.airingAt);
    return map;
  }, [schedule]);

  const count = totalEpisodes ?? (schedule?.length ? Math.max(...schedule.map((node) => node.episode)) : 0);
  if (count <= 0) return null;

  const progress = entry?.progress ?? 0;
  const noun = mediaType === 'MANGA' ? 'chapter' : 'episode';
  const pages = Math.ceil(count / PAGE);
  const page = Math.min(pages - 1, picked ?? pageOf(progress + 1, count));
  const first = page * PAGE + 1;
  const cells = Array.from({ length: Math.min(PAGE, count - first + 1) }, (_, index) => first + index);
  const cellWidth = (width - spacing.gutter * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  return (
    <View style={{ marginTop: 34, gap: 14 }}>
      <SectionHeader
        title={mediaType === 'MANGA' ? 'Chapters' : 'Episodes'}
        meta={entry ? `${progress} of ${count}` : String(count)}
      />

      {pages > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: spacing.gutter }}
          contentOffset={{ x: Math.max(0, page - 1) * 84, y: 0 }}
        >
          {Array.from({ length: pages }, (_, index) => {
            const from = index * PAGE + 1;
            const to = Math.min(count, from + PAGE - 1);
            return (
              <Chip
                key={from}
                label={from === to ? String(from) : `${from} to ${to}`}
                selected={index === page}
                onPress={() => setPicked(index)}
              />
            );
          })}
        </ScrollView>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: spacing.gutter }}>
        {cells.map((episode) => {
          const watched = episode <= progress;
          const next = entry !== null && episode === progress + 1;
          const airs = airedAt.get(episode);
          const future = !watched && airs !== undefined && airs * 1000 > Date.now();
          return (
            <EpisodeCell
              key={episode}
              episode={episode}
              width={cellWidth}
              place={episode - first}
              watched={watched}
              next={next}
              dim={future && !next}
              progress={progress}
              onPress={() => {
                if (!entry) {
                  onRequireEntry();
                  return;
                }
                haptics.tick();
                // Tapping the episode you just finished toggles it back off.
                setEpisode(entry.anilistId, watched && episode === progress ? episode - 1 : episode);
              }}
              accessibilityLabel={`${noun} ${episode}${watched ? ', done' : next ? ', next' : ''}${
                future ? `, airs ${formatDate(airs * 1000)}` : ''
              }`}
              accessibilityHint={
                watched && episode === progress ? `Takes this ${noun} back off` : `Logs everything up to ${noun} ${episode}`
              }
            />
          );
        })}
      </View>

      <Text variant="small" colour="onSurfaceVariant" style={{ paddingHorizontal: spacing.gutter }}>
        {`Tap ${mediaType === 'MANGA' ? 'a chapter' : 'an episode'} to ${entry ? 'log everything up to it' : 'start tracking'}.`}
      </Text>
    </View>
  );
}

/**
 * One block in the grid. When progress jumps, the change runs through the
 * blocks in between like a row of dominoes, starting from where you were.
 */
function EpisodeCell({
  episode,
  width,
  place,
  watched,
  next,
  dim,
  progress,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  episode: number;
  width: number;
  /** Position on the page, for the opening cascade. */
  place: number;
  watched: boolean;
  next: boolean;
  dim: boolean;
  progress: number;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint: string;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const appear = useSharedValue(reduced ? 1 : 0);
  const fill = useSharedValue(watched ? 1 : 0);
  const kick = useSharedValue(0);
  const tip = useSharedValue(next && reduced ? 1 : 0);
  const last = useRef({ watched, progress });

  useEffect(() => {
    if (reduced) appear.value = 1;
    else {
      // Diagonal, from the top left.
      const wave = (place % COLUMNS) + Math.floor(place / COLUMNS);
      appear.value = withDelay(260 + wave * 38, withSpring(1, spring.drop));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    const before = last.current;
    last.current = { watched, progress };
    if (before.watched === watched) return;
    const target = watched ? 1 : 0;
    if (reduced) {
      fill.value = target;
      return;
    }
    const wait = Math.min(27, Math.max(0, watched ? episode - before.progress - 1 : before.progress - episode)) * 34;
    fill.value = withDelay(wait, withSpring(target, { damping: 14, stiffness: 240, mass: 0.6 }));
    kick.value = withDelay(wait, withSequence(withTiming(1, { duration: 80 }), withSpring(0, spring.pop)));
  }, [watched, progress, episode, reduced, fill, kick]);

  useEffect(() => {
    if (reduced) tip.value = next ? 1 : 0;
    else tip.value = next ? withDelay(420, withSpring(1, { damping: 5, stiffness: 130, mass: 0.8 })) : withTiming(0, { duration: 160 });
  }, [next, reduced, tip]);

  const cell = useAnimatedStyle(() => ({
    opacity: Math.min(1, appear.value * 2) * (dim ? 0.55 : 1),
    transform: [
      { perspective: 500 },
      { translateX: 5 * tip.value },
      { translateY: tip.value - 16 * kick.value - 24 * (1 - appear.value) },
      { rotateZ: `${12 * tip.value}deg` },
      { rotateX: `${-70 * (1 - appear.value) + 50 * kick.value}deg` },
      { scale: 1 + kick.value * 0.12 },
    ],
  }));
  const cover = useAnimatedStyle(() => ({
    opacity: Math.min(1, fill.value * 1.6),
    transform: [{ scale: 0.4 + 0.6 * fill.value }],
  }));

  const face = { borderRadius: radii.DEFAULT, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <Animated.View style={[{ width, height: CELL_HEIGHT, zIndex: next ? 1 : 0, transformOrigin: 'top left' }, cell]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: watched }}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={[face, { flex: 1, backgroundColor: next ? colors.next : colors.surfaceContainerHigh }]}
      >
        <Text variant="row" colour={next ? colors.onNext : colors.onSurface} numberOfLines={1}>{episode}</Text>
        <Animated.View style={[StyleSheet.absoluteFill, face, { backgroundColor: colors.watched }, cover]}>
          <Text variant="row" colour={colors.onPrimary} numberOfLines={1}>{episode}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
