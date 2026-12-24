import { useRouter } from 'expo-router';
import React, { useCallback, useRef } from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { LibraryEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { openQuickAddForEntry } from '@/features/catalogue/quickAdd';
import type { NextEpisodeState } from '@/features/progress/nextEpisode';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { captureHero } from '@/features/title/hero';
import { totalUnits, unitNoun } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { aspect, radii } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { IncrementButton } from '@/ui/Incrementer';
import { Ledge } from '@/ui/Ledge';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

/** The "Covers" view: poster, count, ledge, with the plus on the art itself (F-05). */
export function LibraryCard({
  entry,
  state,
  width,
  scrollY,
  itemOffset,
}: {
  entry: LibraryEntry;
  state: NextEpisodeState;
  width: number;
  scrollY?: SharedValue<number>;
  itemOffset?: number;
}) {
  const router = useRouter();
  const language = useSettingsStore((store) => store.settings.titleLanguage);
  const { logEpisode } = useProgressActions();
  const coverRef = useRef<View>(null);

  const title = resolveTitle(entry.snapshot.title, language);
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const height = width / aspect.cover;
  const active = entry.status === 'WATCHING' || entry.status === 'REWATCHING';
  const count = total ? `${entry.progress} of ${total}` : `${entry.progress} ${unitNoun(entry, entry.progress !== 1)}`;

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
      style={{ width, gap: 10 }}
      radiusFrom={radii.lg}
      nativeFeedback
      haptic={false}
      accessibilityLabel={`${title}, ${count}`}
      accessibilityHint={`Opens details for ${title}. Long press to change its list.`}
    >
      <View ref={coverRef} collapsable={false} style={{ width, height }}>
        <Cover
          uri={entry.snapshot.coverImage}
          width={width}
          height={height}
          radius={radii.lg}
          scrollY={scrollY}
          itemOffset={itemOffset}
        />
        {active && state.kind === 'ready' ? (
          <IncrementButton
            onIncrement={() => logEpisode(entry.anilistId)}
            accessibilityLabel={`Log ${noun} ${state.episode} of ${title}`}
            style={{ position: 'absolute', right: 8, bottom: 8 }}
          />
        ) : null}
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="label" numberOfLines={1}>{title}</Text>
        <Text variant="small" colour="onSurfaceVariant" numberOfLines={1}>{count}</Text>
      </View>
      <Ledge progress={entry.progress} total={total} width={width} height={12} />
    </PressableScale>
  );
}
