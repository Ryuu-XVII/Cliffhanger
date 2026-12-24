import React, { useEffect } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

/** A logged episode letting go: it tumbles off the bottom of the screen and is gone. */
export function FallingBlock({
  size,
  radius,
  distance,
  delay = 0,
  onDone,
  style,
  children,
}: {
  size: number;
  radius: number;
  distance: number;
  delay?: number;
  onDone: () => void;
  style?: ViewStyle;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const fall = useSharedValue(0);

  useEffect(() => {
    fall.value = withDelay(delay, withTiming(1, { duration: 820, easing: Easing.in(Easing.quad) }, (finished) => {
      if (finished) runOnJS(onDone)();
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animated = useAnimatedStyle(() => ({
    opacity: 1 - Math.max(0, fall.value - 0.75) * 4,
    transform: [
      // A small hop before gravity wins.
      { translateY: distance * fall.value - 46 * Math.sin(Math.min(1, fall.value * 3) * Math.PI) },
      { translateX: 34 * fall.value },
      { rotate: `${14 + 300 * fall.value}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.next,
        },
        style,
        animated,
      ]}
    >
      {children}
    </Animated.View>
  );
}
