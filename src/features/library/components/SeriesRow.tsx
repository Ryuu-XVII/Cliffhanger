import { useRouter } from 'expo-router';
import React, { useCallback, useRef } from 'react';
import { View, useWindowDimensions } from 'react-native';

import type { LibraryEntry } from '@/data/models';
import { formatScore } from '@/data/score';
import { resolveTitle } from '@/data/titles';
import { openQuickAddForEntry } from '@/features/catalogue/quickAdd';
import { homeEpisodeLine, nextEpisodeLine, type NextEpisodeState } from '@/features/progress/nextEpisode';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { captureHero } from '@/features/title/hero';
import { totalUnits, unitNoun } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { IncrementButton } from '@/ui/Incrementer';
import { Ledge } from '@/ui/Ledge';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

const GAP = 14;
const TRAILING = 48;

/**
 * A series in a list: cover, title, where you are, the ledge. The plus is only
 * there when there is an episode to log; a caught-up show has its air date in
 * the same place instead.
 */
export function SeriesRow({
  entry,
  state,
  now,
  placement = 'library',
}: {
  entry: LibraryEntry;
  state: NextEpisodeState;
  now: Date;
  /** Home rows are slightly smaller and lead with what is next. */
  placement?: 'home' | 'library';
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const settings = useSettingsStore((store) => store.settings);
  const { logEpisode } = useProgressActions();
  const coverRef = useRef<View>(null);

  const home = placement === 'home';
  const coverWidth = home ? 60 : 64;
  const coverHeight = home ? 84 : 90;
  const title = resolveTitle(entry.snapshot.title, settings.titleLanguage);
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const active = entry.status === 'WATCHING' || entry.status === 'REWATCHING';
  const line = home ? homeEpisodeLine(entry, state, now) : nextEpisodeLine(entry, state, now);
  const score = !home && !active && entry.score !== null
    ? formatScore(entry.score, settings.scoreFormat)
    : null;
  const ledgeWidth = width - spacing.gutter * 2 - coverWidth - TRAILING - GAP * 2;

  const open = useCallback(async () => {
    await captureHero(coverRef.current, entry.anilistId, entry.snapshot.coverImage);
    router.push({ pathname: '/title/[id]', params: { id: String(entry.anilistId) } });
  }, [router, entry.anilistId, entry.snapshot.coverImage]);

  return (
    <PressableScale
      onPress={open}
      // Same gesture as a catalogue card: status, edit and remove without
      // a round trip through the detail screen.
      onLongPress={() => openQuickAddForEntry(entry)}
      delayLongPress={280}
      // A long press is invisible to a screen reader, so publish it as an action.
      accessibilityActions={[{ name: 'longpress', label: 'Change list' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openQuickAddForEntry(entry);
      }}
      nativeFeedback
      haptic={false}
      radiusFrom={radii.md}
      accessibilityLabel={`${title}. ${line}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}
    >
      <View ref={coverRef} collapsable={false}>
        <Cover uri={entry.snapshot.coverImage} width={coverWidth} height={coverHeight} radius={radii.md} />
      </View>

      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="row" numberOfLines={1}>{title}</Text>
        <Text variant="small" colour="onSurfaceVariant" numberOfLines={1}>{line}</Text>
        <Ledge progress={entry.progress} total={total} width={ledgeWidth} style={{ marginTop: 8 }} />
      </View>

      <View style={{ width: TRAILING, alignItems: 'center' }}>
        {state.kind === 'waiting' ? (
          <AirDate airingAt={state.airingAt} />
        ) : active && state.kind === 'ready' ? (
          <IncrementButton
            onIncrement={() => logEpisode(entry.anilistId)}
            accessibilityLabel={`Log ${noun} ${state.episode} of ${title}`}
          />
        ) : score ? (
          <View accessible accessibilityLabel={`Your score ${score}`} style={{ alignItems: 'center' }}>
            <Text variant="tab" colour="onSurfaceVariant">Score</Text>
            <Text variant="displaySm">{score}</Text>
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
}

function AirDate({ airingAt }: { airingAt: number }) {
  const date = new Date(airingAt * 1000);
  return (
    <View style={{ alignItems: 'center' }}>
      <Text variant="tab" colour="onSurfaceVariant">
        {date.toLocaleDateString('en-GB', { weekday: 'short' })}
      </Text>
      <Text variant="displaySm">{date.getDate()}</Text>
    </View>
  );
}
