import { useIsFocused, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, type SharedValue } from 'react-native-reanimated';

import type { LibraryEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { openQuickAddForEntry } from '@/features/catalogue/quickAdd';
import { airsWhen, type NextEpisodeState } from '@/features/progress/nextEpisode';
import { LogButton } from '@/features/progress/LogButton';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { captureHero } from '@/features/title/hero';
import { FallingBlock } from '@/fx/FallingBlock';
import { HangingBlock } from '@/fx/HangingBlock';
import { DepthLayer } from '@/fx/tilt';
import { Enter, useReducedMotion } from '@/motion';
import { totalUnits, unitNoun, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';

/** Art and notch proportions from the 390-wide Figma frame. */
const ART_HEIGHT = 356;
const NOTCH_HEIGHT = 84;
const BLOCK = 62;
/** The edge never runs so far that the block has nowhere to hang. */
const MIN_EDGE = 64;
const BLOCK_SPACE = 100;
/** More than this at once is a blur. */
const MAX_FALLING = 7;
/** Room the block plus the "more after this one" note need beside it. */
const NOTE_SPACE = 180;

/**
 * The top of Home: the artwork is a cliff, cut where you stopped, and the next
 * episode hangs off its edge. It carries the single most likely action in the
 * app - log the next episode of what you are actually watching - one tap from
 * launch (F-05).
 */
export function UpNext({ entry, state, now, scrollY, available }: {
  entry: LibraryEntry;
  state: NextEpisodeState;
  now: Date;
  scrollY: SharedValue<number>;
  /** How many episodes are out and not logged yet. */
  available: number;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width, height: screenHeight } = useWindowDimensions();
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const language = useSettingsStore((store) => store.settings.titleLanguage);
  const { logEpisode } = useProgressActions();
  const artRef = useRef<View>(null);

  const title = resolveTitle(entry.snapshot.title, language);
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const artUri = entry.snapshot.coverImage ?? entry.snapshot.bannerImage;

  const share = total ? Math.min(1, entry.progress / total) : 0.54;
  const finished = state.kind === 'done';
  const edge = finished
    ? width
    : Math.round(Math.min(width - BLOCK_SPACE, Math.max(MIN_EDGE, width * share)));
  const remaining = total !== null && !finished ? total - state.episode : 0;
  const showNote = state.kind === 'ready' && remaining > 0 && width - edge >= NOTE_SPACE;

  /*
   * Logging is a small scene: the old block lets go and tumbles away, the cliff
   * grows out to where you are now, and the next block drops in and swings.
   */
  const [falling, setFalling] = useState<{ episodes: number[]; edge: number } | null>(null);
  const before = useRef({ id: entry.anilistId, progress: entry.progress, edge });
  useEffect(() => {
    const last = before.current;
    if (!reduced && last.id === entry.anilistId && entry.progress > last.progress) {
      // A held button logs several, and they come down one after another.
      const count = Math.min(MAX_FALLING, entry.progress - last.progress);
      setFalling({ episodes: Array.from({ length: count }, (_, index) => entry.progress - count + 1 + index), edge: last.edge });
    }
    before.current = { id: entry.anilistId, progress: entry.progress, edge };
  }, [entry.anilistId, entry.progress, edge, reduced]);

  const cut = useSharedValue(edge);
  useEffect(() => {
    cut.value = reduced ? edge : withDelay(180, withSpring(edge, { damping: 15, stiffness: 120 }));
  }, [edge, reduced, cut]);
  const notch = useAnimatedStyle(() => ({ transform: [{ translateX: cut.value }] }));
  // Slower than the page on the way up, and it grows a little when pulled down.
  const parallax = useAnimatedStyle(() => ({
    transform: [
      { translateY: Math.max(0, scrollY.value) * 0.32 },
      { scale: 1 + Math.max(0, -scrollY.value) / ART_HEIGHT },
    ],
  }));

  const open = useCallback(async () => {
    await captureHero(artRef.current, entry.anilistId, artUri);
    router.push({ pathname: '/title/[id]', params: { id: String(entry.anilistId) } });
  }, [router, entry.anilistId, artUri]);

  return (
    <View>
      {/* Above the text below it, so a falling block passes in front. */}
      <Pressable
        onPress={open}
        onLongPress={() => openQuickAddForEntry(entry)}
        delayLongPress={280}
        accessibilityRole="button"
        accessibilityLabel={`Up next: ${title}`}
        accessibilityHint={`Opens details for ${title}`}
        // A long press is invisible to a screen reader, so publish it as an action.
        accessibilityActions={[{ name: 'longpress', label: 'Change list' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'longpress') openQuickAddForEntry(entry);
        }}
        style={{ height: ART_HEIGHT, zIndex: 2 }}
      >
        <View ref={artRef} collapsable={false} style={StyleSheet.absoluteFill}>
          <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
            <Animated.View style={[StyleSheet.absoluteFill, parallax]}>
              <DepthLayer active={focused}>
                <Cover uri={artUri} radius={0} priority="high" />
              </DepthLayer>
            </Animated.View>
          </View>
        </View>
        {finished ? null : (
          <>
            {/* The cut: page ground laid over the art past where you stopped. */}
            <Animated.View style={[styles.notch, { backgroundColor: colors.background }, notch]} />
            <HangingBlock
              // A new episode or a new series is a new block.
              key={`${entry.anilistId}:${state.episode}`}
              size={BLOCK}
              radius={radii.md}
              active={focused}
              delay={falling ? 320 : 200}
              style={{ ...styles.block, left: edge + 22 }}
            >
              <BlockNumber episode={state.episode} />
            </HangingBlock>
          </>
        )}
        {showNote ? (
          <Enter key={entry.progress} from="right" delay={420} style={[styles.note, { left: edge + 102 }]}>
            <Text variant="label" colour="onSurfaceVariant">{`${remaining} more after\nthis one`}</Text>
          </Enter>
        ) : null}
        {falling ? falling.episodes.map((episode, index) => (
          <FallingBlock
            key={episode}
            size={BLOCK}
            radius={radii.md}
            distance={screenHeight}
            delay={index * 95}
            onDone={() => {
              if (index === falling.episodes.length - 1) setFalling(null);
            }}
            style={{ ...styles.block, left: falling.edge + 22 - (index % 3) * 26, zIndex: 5 }}
          >
            <BlockNumber episode={episode} />
          </FallingBlock>
        )) : null}
      </Pressable>

      <View style={styles.info}>
        <Enter key={entry.anilistId} from="left" delay={120}>
          <Text variant="display" numberOfLines={3}>{title}</Text>
        </Enter>
        <Text variant="body" colour="onSurfaceVariant">{summary(entry, state, now)}</Text>
        <View style={styles.actions}>
          {state.kind === 'ready' ? (
            <>
              <LogButton
                noun={noun}
                next={state.episode}
                available={available}
                hint
                onLog={(count) => logEpisode(entry.anilistId, count)}
                style={{ flex: 1 }}
              />
              <Button variant="secondary" label="Details" onPress={() => void open()} />
            </>
          ) : state.kind === 'waiting' ? (
            <ReminderButton entry={entry} when={airsWhen(state.airingAt, now)} />
          ) : (
            <Button variant="secondary" label="Details" onPress={() => void open()} style={{ flex: 1 }} />
          )}
        </View>
      </View>
    </View>
  );
}

function BlockNumber({ episode }: { episode: number }) {
  const { colors } = useTheme();
  return (
    <Text variant="display" colour={colors.onNext} numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: BLOCK - 8 }}>
      {episode}
    </Text>
  );
}

function summary(entry: LibraryEntry, state: NextEpisodeState, now: Date): string {
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const place = `${noun} ${entry.progress}${total ? ` of ${total}` : ''}`;
  if (state.kind === 'done') return `You’ve finished all ${total} ${unitNoun(entry, true)}.`;
  if (state.kind === 'waiting') {
    return `You’re caught up at ${place}. Episode ${state.episode} airs ${airsWhen(state.airingAt, now)}.`;
  }
  const minutes = entry.mediaType === 'MANGA' ? null : entry.snapshot.episodeMinutes;
  const length = minutes ? ` The next one is ${minutes} minutes.` : '';
  if (entry.progress === 0) return `Start with ${noun} 1${total ? ` of ${total}` : ''}.`;
  return `You stopped at ${place}.${length}`;
}

/** Turns on this title's airing alert, or sends you to allow alerts first. */
function ReminderButton({ entry, when }: { entry: LibraryEntry; when: string }) {
  const router = useRouter();
  const update = useLibraryStore((store) => store.update);
  const enabled = useSettingsStore((store) => store.settings.notificationsEnabled);
  const byDefault = useSettingsStore((store) => store.settings.notifyOnAiringDefault);
  const set = enabled && (entry.notify ?? byDefault);

  return (
    <Button
      variant="secondary"
      label={set ? `You’ll get an alert ${when}` : `Remind me ${when}`}
      disabled={set}
      style={{ flex: 1 }}
      onPress={() => {
        update(entry.anilistId, { notify: true });
        if (enabled) {
          toast.success('Reminder set');
          return;
        }
        toast.show('Turn on airing alerts to get this reminder');
        router.push('/settings/notifications');
      }}
    />
  );
}

const styles = StyleSheet.create({
  notch: { position: 'absolute', left: 0, bottom: 0, width: '100%', height: NOTCH_HEIGHT },
  block: {
    position: 'absolute',
    top: ART_HEIGHT - NOTCH_HEIGHT + 3,
  },
  note: { position: 'absolute', top: ART_HEIGHT - NOTCH_HEIGHT + 24 },
  info: { paddingHorizontal: spacing.gutter, paddingTop: 20, gap: 6 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 12 },
});
