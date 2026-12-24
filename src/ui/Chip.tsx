import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { spring, useReducedMotion } from '@/motion';

import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  onPress?: (event: GestureResponderEvent) => void;
  selected?: boolean;
  /** Quiet trailing count, e.g. Watching 7. */
  count?: number;
  /** Sits on a sheet rather than the page, so it needs the darker step. */
  onSheet?: boolean;
  /** Shows a cross: tapping removes the thing the chip stands for. */
  removable?: boolean;
  /** Struck through: this filter excludes rather than includes. */
  negated?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'tab' | 'radio';
  haptic?: boolean;
  nativeFeedback?: boolean;
}

/** One chip for every choice in the app: filters, tabs, genres, settings. */
export function Chip({
  label,
  onPress,
  selected = false,
  count,
  onSheet = false,
  removable = false,
  negated = false,
  style,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  haptic,
  nativeFeedback,
}: ChipProps) {
  const { colors } = useTheme();

  const background = selected
    ? colors.primary
    : onSheet ? colors.surfaceContainerHigh : colors.surfaceContainerLow;
  const quiet = selected ? colors.onPrimary : colors.onSurfaceVariant;
  const foreground = selected ? colors.onPrimary : negated ? colors.error : colors.onSurface;

  const box = [styles.chip, { backgroundColor: background }, style ?? {}];
  const content = (
    <>
      <Text
        variant="label"
        colour={foreground}
        style={negated ? { textDecorationLine: 'line-through' } : undefined}
      >
        {label}
      </Text>
      {count !== undefined ? <Text variant="label" colour={quiet}>{count}</Text> : null}
      {removable ? <Glyph name="close" size={14} color={quiet} /> : null}
    </>
  );

  // Being chosen gives a chip a kick; it does not play for one that starts chosen.
  const reduced = useReducedMotion();
  const pop = useSharedValue(0);
  const wasSelected = useRef(selected);
  useEffect(() => {
    if (selected && !wasSelected.current && !reduced) {
      pop.value = withSequence(withTiming(1, { duration: 70 }), withSpring(0, spring.pop));
    }
    wasSelected.current = selected;
  }, [selected, reduced, pop]);
  const popped = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pop.value * 0.14 }, { rotate: `${pop.value * -4}deg` }],
  }));

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel ?? label} style={box}>
        {content}
      </View>
    );
  }

  return (
    <Animated.View style={popped}>
    <PressableScale
      onPress={onPress}
      haptic={haptic}
      nativeFeedback={nativeFeedback}
      radiusFrom={radii.md}
      scaleTo={0.94}
      rotateTo={0}
      hitSlop={2}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      style={box}
    >
      {content}
    </PressableScale>
    </Animated.View>
  );
}

/** Wrapping row of chips - the only way chips are ever laid out in a block. */
export function ChipGroup({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.group, style ?? {}]}>{children}</View>;
}

export type TriChipState = 'neutral' | 'included' | 'excluded';

/** Neutral, included, excluded: how genres and tags are filtered. */
export function TriChip({
  label,
  state,
  onPress,
  onSheet,
}: {
  label: string;
  state: TriChipState;
  onPress: () => void;
  onSheet?: boolean;
}) {
  const suffix = { neutral: '', included: ', included', excluded: ', excluded' }[state];
  const hint = {
    neutral: 'Tap to include',
    included: 'Tap to exclude',
    excluded: 'Tap to clear',
  }[state];

  return (
    <Chip
      label={label}
      selected={state === 'included'}
      negated={state === 'excluded'}
      onSheet={onSheet}
      onPress={onPress}
      accessibilityLabel={`${label}${suffix}`}
      accessibilityHint={hint}
    />
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
