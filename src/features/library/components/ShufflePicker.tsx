import { useRouter } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import type { LibraryEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { BurstCanvas } from '@/fx/burst';
import { haptics, spring, useReducedMotion } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';

const COVER = { width: 200, height: 284 };
const STEP = COVER.height + 18;
const SPINS = 14;
const SPIN_MS = 2300;
/** Long enough to read the title before the page opens. */
const HOLD_MS = 900;

/** A reel of your planning list that slows down and stops on tonight's show. */
export function ShufflePicker({ entries, onClose }: { entries: LibraryEntry[]; onClose: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const language = useSettingsStore((state) => state.settings.titleLanguage);

  const reel = useMemo(() => {
    const draw = () => entries[Math.floor(Math.random() * entries.length)] as LibraryEntry;
    const items = [draw()];
    while (items.length < SPINS) {
      const next = draw();
      // Two of the same in a row reads as the reel sticking.
      if (entries.length === 1 || next !== items[items.length - 1]) items.push(next);
    }
    return items;
    // One draw per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pick = reel[reel.length - 1] as LibraryEntry;

  const position = useSharedValue(0);
  const landed = useSharedValue(0);

  const open = () => {
    onClose();
    router.push({ pathname: '/title/[id]', params: { id: String(pick.anilistId) } });
  };

  useEffect(() => {
    const spin = reduced ? 0 : SPIN_MS;
    position.value = reduced
      ? SPINS - 1
      : withTiming(SPINS - 1, { duration: SPIN_MS, easing: Easing.bezier(0.12, 0.7, 0.1, 1) });
    landed.value = withDelay(spin, withSequence(withTiming(1, { duration: 90 }), withSpring(0.5, spring.pop)));
    const celebrate = setTimeout(() => haptics.celebrate(), spin);
    const leave = setTimeout(open, spin + HOLD_MS);
    return () => {
      clearTimeout(celebrate);
      clearTimeout(leave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One tick per cover that passes, so you can feel it slowing down.
  useAnimatedReaction(
    () => Math.round(position.value),
    (current, previous) => {
      if (previous !== null && current !== previous) runOnJS(haptics.press)();
    },
  );

  const strip = useAnimatedStyle(() => ({ transform: [{ translateY: -position.value * STEP }] }));
  const frame = useAnimatedStyle(() => ({ transform: [{ scale: 1 + landed.value * 0.16 }] }));
  const caption = useAnimatedStyle(() => ({
    opacity: Math.min(1, landed.value * 2),
    transform: [{ translateY: (1 - Math.min(1, landed.value * 2)) * 24 }],
  }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.root, { backgroundColor: colors.background }]} accessibilityLiveRegion="polite">
        <Animated.View style={[styles.window, frame]}>
          <Animated.View style={strip}>
            {reel.map((entry, index) => (
              <View key={index} style={{ height: STEP }}>
                <Cover uri={entry.snapshot.coverImage} width={COVER.width} height={COVER.height} radius={radii.xl} thumbnail />
              </View>
            ))}
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.caption, caption]}>
          <Text variant="displayMd" align="center" numberOfLines={3}>
            {resolveTitle(pick.snapshot.title, language)}
          </Text>
        </Animated.View>
        {reduced ? null : (
          <BurstCanvas burst={{ id: 0, x: width / 2, y: height / 2 - 60, count: 46, power: 1.3 }} delay={SPIN_MS} />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  window: { width: COVER.width, height: COVER.height, borderRadius: radii.xl, overflow: 'hidden' },
  caption: { minHeight: 90, paddingHorizontal: 32, paddingTop: 44 },
});
