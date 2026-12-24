import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Enter, spring, useReducedMotion } from '@/motion';

import { useTheme } from '@/theme/ThemeProvider';
import { ledgeShape, OPEN_ENDED_BLOCKS } from './ledgeShape';
import { Text } from './Text';

/**
 * The episode ledge: watched episodes are solid ground, the next one hangs off
 * the edge in yellow, and the rest wait lower down. It replaces every progress
 * bar in the app, because "how far from the edge am I" is the question.
 */

export function Ledge({
  progress,
  total,
  width,
  height = 14,
  style,
  accessibilityLabel,
}: {
  progress: number;
  total: number | null;
  width: number;
  height?: number;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const { blocks, done, hasNext } = useMemo(() => ledgeShape(progress, total), [progress, total]);

  const gap = blocks > 16 ? 2 : 3;
  // An open-ended ledge keeps a normal block size instead of stretching to fill.
  const slots = total ? blocks : OPEN_ENDED_BLOCKS;
  const block = (width - gap * (slots - 1)) / slots;
  const drop = Math.round(height * 0.55);
  const radius = Math.min(3, block / 3);

  return (
    <View
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      accessibilityValue={total ? { now: progress, min: 0, max: total } : undefined}
      style={[{ width, height: height + drop }, style ?? {}]}
    >
      <Wipe width={width}>
        {Array.from({ length: blocks }, (_, index) => {
          if (index === done) return null;
          const watched = index < done;
          return (
            <View
              key={index}
              style={{
                position: 'absolute',
                left: index * (block + gap),
                top: watched ? 0 : drop * 2 - 2,
                width: block,
                height: watched ? height : height - drop + 2,
                borderRadius: radius,
                backgroundColor: watched ? colors.watched : colors.unwatched,
              }}
            />
          );
        })}
      </Wipe>
      {hasNext ? (
        // Keyed by place, so logging an episode lands it and drops in the next.
        <NextBlock key={done} style={{
          left: done * (block + gap) + height * 0.28,
          top: drop * 0.45,
          width: block,
          height,
          borderRadius: radius,
        }} />
      ) : null}
    </View>
  );
}

/** Uncovers the ledge from the left, with two moving views however many blocks. */
function Wipe({ width, children }: { width: number; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    shown.value = reduced ? 1 : withDelay(140, withTiming(1, WIPE));
  }, [reduced, shown]);
  const frame = useAnimatedStyle(() => ({ transform: [{ translateX: -width * (1 - shown.value) }] }));
  const content = useAnimatedStyle(() => ({ transform: [{ translateX: width * (1 - shown.value) }] }));
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, frame]}>
        <Animated.View style={[StyleSheet.absoluteFill, content]}>{children}</Animated.View>
      </Animated.View>
    </View>
  );
}

const WIPE = { duration: 620, easing: Easing.out(Easing.cubic) };
const TIPPED = 16;

function NextBlock({ style }: { style: ViewStyle }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const fall = useSharedValue(reduced ? 1 : 0);
  const angle = useSharedValue(reduced ? TIPPED : -30);
  useEffect(() => {
    if (reduced) return;
    fall.value = withDelay(420, withSpring(1, spring.drop));
    angle.value = withDelay(480, withSpring(TIPPED, { damping: 4, stiffness: 120, mass: 0.7 }));
    return () => {
      cancelAnimation(fall);
      cancelAnimation(angle);
    };
  }, [reduced, fall, angle]);
  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, fall.value * 3),
    transform: [{ translateY: -26 * (1 - fall.value) }, { rotate: `${angle.value}deg` }],
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', backgroundColor: colors.next, transformOrigin: 'top left' },
        style,
        animated,
      ]}
    />
  );
}

/** A plain share of a whole in the same block vocabulary, used by Stats. */
export function BlockBar({
  share,
  width,
  blocks = 20,
  height = 12,
  accessibilityLabel,
}: {
  /** 0 to 1. */
  share: number;
  width: number;
  blocks?: number;
  height?: number;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const gap = 3;
  const size = (width - gap * (blocks - 1)) / blocks;
  // Anything above zero earns a block, so a small share never reads as none.
  const filled = share > 0 ? Math.max(1, Math.round(Math.min(1, share) * blocks)) : 0;
  return (
    <View
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      style={{ width, height }}
    >
      <Wipe width={width}>
      <View style={{ flexDirection: 'row', gap }}>
      {Array.from({ length: blocks }, (_, index) => (
        <View
          key={index}
          style={{
            width: size,
            height,
            borderRadius: 3,
            backgroundColor: index < filled ? colors.watched : colors.unwatched,
          }}
        />
      ))}
      </View>
      </Wipe>
    </View>
  );
}

/** Columns of stacked blocks over labels: titles per month, scores per point. */
export function BlockColumns({
  columns,
  gap = 5,
  accessibilityLabel,
}: {
  columns: Array<{ key: string; label: string; blocks: number; emphasised?: boolean }>;
  gap?: number;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap }}
    >
      {columns.map((column, position) => (
        <View key={column.key} style={{ flex: 1, gap: 3, alignItems: 'center' }}>
          {Array.from({ length: column.blocks }, (_, index) => (
            // Stacks from the bottom up, column after column.
            <Enter
              key={index}
              from="drop"
              delay={position * 40 + (column.blocks - 1 - index) * 55}
              style={{ alignSelf: 'stretch', height: 11, borderRadius: 3, backgroundColor: colors.watched }}
            />
          ))}
          <Text variant="tab" colour={column.emphasised ? 'onSurface' : 'onSurfaceVariant'}>
            {column.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
