import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { timing, useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

const TRAVEL = 20;

/** The visual half of a switch; `ToggleRow` owns the press and semantics. */
export function Toggle({ value }: { value: boolean }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const offset = useSharedValue(value ? TRAVEL : 0);

  useEffect(() => {
    offset.value = reduced
      ? withTiming(value ? TRAVEL : 0, timing.reduced)
      : withSpring(value ? TRAVEL : 0, { damping: 13, stiffness: 260, mass: 0.7 });
  }, [value, reduced, offset]);

  const thumb = useAnimatedStyle(() => {
    // Stretches in the middle of the trip and squares up as it lands.
    const middle = Math.max(0, 1 - Math.abs(offset.value - TRAVEL / 2) / (TRAVEL / 2));
    return { transform: [{ translateX: offset.value }, { scaleX: 1 + middle * 0.35 }, { scaleY: 1 - middle * 0.18 }] };
  });

  return (
    <View
      style={{
        width: 52,
        height: 32,
        padding: 4,
        borderRadius: radii.md,
        backgroundColor: value ? colors.primary : colors.surfaceContainerHigh,
      }}
    >
      <Animated.View
        style={[
          {
            width: 24,
            height: 24,
            borderRadius: radii.sm,
            backgroundColor: value ? colors.onPrimary : colors.onSurfaceVariant,
          },
          thumb,
        ]}
      />
    </View>
  );
}
