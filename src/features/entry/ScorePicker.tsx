import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import type { ScoreFormat } from '@/data/models';
import { fromDisplayScore, toDisplayScore } from '@/data/score';
import { burstAt } from '@/fx/burst';
import { haptics, spring, useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui/Text';

/** Points on the scale and what one block is worth. 100 points wraps to two rows. */
const SCALES: Record<ScoreFormat, { max: number; step: number }> = {
  POINT_5: { max: 5, step: 1 },
  POINT_10: { max: 10, step: 1 },
  POINT_100: { max: 100, step: 5 },
};

const PER_ROW = 10;

/**
 * F-06 - a run of blocks, three display formats. Blocks fill up to the score,
 * and tapping the current score clears it. The value handed up is always 0-100;
 * the conversion happens here and nowhere else (§8).
 */
export function ScorePicker({
  score,
  format,
  onChange,
}: {
  score: number | null;
  format: ScoreFormat;
  onChange: (score: number | null) => void;
}) {
  const display = toDisplayScore(score, format);
  const { max, step } = SCALES[format];
  const values = Array.from({ length: max / step }, (_, index) => (index + 1) * step);
  const rows = Array.from({ length: Math.ceil(values.length / PER_ROW) }, (_, index) =>
    values.slice(index * PER_ROW, (index + 1) * PER_ROW));

  return (
    <View style={{ gap: 5 }} accessibilityRole="radiogroup">
      {rows.map((row) => (
      <View key={row[0]} style={{ flexDirection: 'row', gap: 5 }}>
        {row.map((value) => {
          const filled = display !== null && Math.round(display) >= value;
          const current = display !== null && Math.round(display / step) * step === value;
          return (
            <ScoreBlock
              key={value}
              value={value}
              place={value / step - 1}
              filled={filled}
              current={current}
              max={max}
              onPress={(event) => {
                haptics.tick();
                if (!current && value === max) burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY, 40, 1.2);
                onChange(current ? null : fromDisplayScore(value, format));
              }}
            />
          );
        })}
      </View>
      ))}
      {display !== null && display % step !== 0 ? (
        <Text variant="small" colour="onSurfaceVariant">{`Your score is ${display} out of ${max}.`}</Text>
      ) : null}
    </View>
  );
}

/** One block of the score. A new score knocks them over in order. */
function ScoreBlock({ value, place, filled, current, max, onPress }: {
  value: number;
  place: number;
  filled: boolean;
  current: boolean;
  max: number;
  onPress: (event: GestureResponderEvent) => void;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const fill = useSharedValue(filled ? 1 : 0);
  const kick = useSharedValue(0);
  const before = useRef(filled);
  useEffect(() => {
    if (before.current === filled) return;
    before.current = filled;
    const target = filled ? 1 : 0;
    if (reduced) {
      fill.value = target;
      return;
    }
    const wait = (filled ? place : Math.max(0, 9 - place)) * 32;
    fill.value = withDelay(wait, withSpring(target, spring.snappy));
    kick.value = withDelay(wait, withSequence(withTiming(1, { duration: 70 }), withSpring(0, spring.pop)));
  }, [filled, place, reduced, fill, kick]);

  const block = useAnimatedStyle(() => ({
    transform: [{ translateY: -14 * kick.value }, { rotate: `${10 * kick.value}deg` }],
  }));
  const cover = useAnimatedStyle(() => ({
    opacity: Math.min(1, fill.value * 1.5),
    transform: [{ scaleY: Math.max(0.01, fill.value) }],
  }));
  const variant = max === 100 ? 'label' : 'row';
  const face = { borderRadius: radii.DEFAULT, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <Animated.View style={[{ flex: 1, height: 44 }, block]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityLabel={`${value} out of ${max}`}
        accessibilityHint={current ? 'Clears your score' : undefined}
        accessibilityState={{ selected: current, checked: current }}
        style={[face, { flex: 1, backgroundColor: colors.surfaceContainerLow }]}
      >
        <Text variant={variant} numberOfLines={1}>{value}</Text>
        <Animated.View style={[StyleSheet.absoluteFill, face, { backgroundColor: colors.primary, transformOrigin: 'bottom' }, cover]}>
          <Text variant={variant} colour={colors.onPrimary} numberOfLines={1}>{value}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
