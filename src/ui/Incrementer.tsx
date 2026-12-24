import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { burstAt } from '@/fx/burst';
import { RollingNumber } from '@/fx/RollingNumber';
import { haptics, spring, timing, useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph } from './Icon';
import { Ledge } from './Ledge';
import { Text } from './Text';

/**
 * THE signature interaction (F-05, §9).
 *
 * One tap from the home screen logs an episode. The response is a spring-driven
 * pop, a burst of accent particles and a haptic tick - all on the UI thread, so
 * it lands well inside the 100ms feedback budget even while the JS thread is
 * busy writing to storage and queueing a sync.
 */

export interface IncrementButtonProps {
  onIncrement: () => void;
  disabled?: boolean;
  size?: number;
  /** Rendered inside the ring, e.g. "12 / 24". */
  accessibilityLabel: string;
  accessibilityHint?: string;
  style?: ViewStyle;
  testID?: string;
  /** Suppresses the burst when the tap was a no-op (already at the last episode). */
  celebrate?: boolean;
}

export function IncrementButton({
  onIncrement,
  disabled = false,
  size = 48,
  accessibilityLabel,
  accessibilityHint = 'Logs one episode',
  style,
  testID,
  celebrate = true,
}: IncrementButtonProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();

  const scale = useSharedValue(1);

  const handlePress = useCallback((event: GestureResponderEvent) => {
    if (disabled) return;

    // Feedback first, work second. The state update below is synchronous but
    // the animation must not wait on it under any circumstance.
    haptics.tick();

    if (reduced) {
      scale.value = withSequence(
        withTiming(0.94, timing.reduced),
        withTiming(1, timing.reduced),
      );
    } else {
      scale.value = withSequence(
        withSpring(0.72, { damping: 14, stiffness: 500 }),
        withSpring(1, spring.pop),
      );
      if (celebrate) burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY, 14, 0.8);
    }

    onIncrement();
  }, [disabled, reduced, onIncrement, scale, celebrate]);

  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={[{ width: size, height: size }, style ?? {}]}>
      <Animated.View style={[StyleSheet.absoluteFill, ringStyle]}>
        <Pressable
          testID={testID}
          onPress={handlePress}
          disabled={disabled}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled }}
          style={{
            width: size,
            height: size,
            borderRadius: radii.lg,
            backgroundColor: disabled ? colors.surfaceContainerHigh : colors.next,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Glyph name="plus" size={size / 2} color={disabled ? colors.onSurfaceVariant : colors.onNext} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

export interface EpisodeCounterProps {
  progress: number;
  total: number | null;
  onIncrement: () => void;
  onDecrement: () => void;
  /** Plural noun: "episodes" or "chapters". */
  unit: string;
  /** Width the ledge under the counter fills. */
  width: number;
}

/**
 * The large counter on the edit screen. The number itself springs on change and
 * announces politely to screen readers rather than firing on every tap.
 */
export function EpisodeCounter({
  progress,
  total,
  onIncrement,
  onDecrement,
  unit,
  width,
}: EpisodeCounterProps) {
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  const previous = useRef(progress);

  useEffect(() => {
    if (previous.current === progress) return;
    previous.current = progress;
    if (reduced) return;
    pop.value = withSequence(
      withSpring(1.18, { damping: 10, stiffness: 420 }),
      withSpring(1, spring.pop),
    );
  }, [progress, reduced, pop]);

  const numberStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const singular = unit.replace(/s$/, '');

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <StepButton icon="minus" onPress={onDecrement} disabled={progress <= 0} label={`Remove one ${singular}`} />
        <View style={{ flex: 1, alignItems: 'center' }} accessibilityLiveRegion="polite">
          <Animated.View style={numberStyle}>
            <RollingNumber variant="display" value={progress} />
          </Animated.View>
          <Text variant="small" colour="onSurfaceVariant">{total ? `of ${total} ${unit}` : unit}</Text>
        </View>
        <StepButton
          icon="plus"
          onPress={onIncrement}
          disabled={total !== null && progress >= total}
          label={`Add one ${singular}`}
          log
        />
      </View>
      <Ledge progress={progress} total={total} width={width} height={18} />
    </View>
  );
}

function StepButton({
  icon,
  onPress,
  disabled,
  label,
  log = false,
}: {
  icon: 'plus' | 'minus';
  onPress: () => void;
  disabled: boolean;
  label: string;
  log?: boolean;
}) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const press = (event: GestureResponderEvent) => {
    haptics.tick();
    if (log) burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY, 14, 0.8);
    scale.value = reduced
      ? withTiming(1, timing.reduced)
      : withSequence(withSpring(0.86, { damping: 16, stiffness: 500 }), withSpring(1, spring.pop));
    onPress();
  };

  return (
    <Animated.View style={style}>
      <Pressable
        onPress={press}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        hitSlop={8}
        style={{
          width: 56,
          height: 56,
          borderRadius: radii.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: log ? colors.next : colors.surfaceContainerLow,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        <Glyph name={icon} size={24} color={log ? colors.onNext : colors.onSurface} />
      </Pressable>
    </Animated.View>
  );
}
