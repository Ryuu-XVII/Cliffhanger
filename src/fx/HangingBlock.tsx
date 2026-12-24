import React, { useEffect } from 'react';
import { type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { spring, useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';

const REST_ANGLE = 14;

/**
 * The next episode, hanging by its corner. It drops in, swings to its resting
 * tilt and then keeps swaying a couple of degrees while it is on screen.
 */
export function HangingBlock({
  size,
  radius,
  active = true,
  delay = 0,
  dropFrom = 160,
  style,
  children,
}: {
  size: number;
  radius: number;
  /** Sways only while true: a covered screen has no reason to animate. */
  active?: boolean;
  delay?: number;
  dropFrom?: number;
  style?: ViewStyle;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const drop = useSharedValue(reduced ? 0 : 1);
  const angle = useSharedValue(reduced ? REST_ANGLE : -6);

  useEffect(() => {
    if (reduced) {
      drop.value = 0;
      angle.value = REST_ANGLE;
      return;
    }
    drop.value = withDelay(delay, withSpring(0, spring.drop));
    return () => cancelAnimation(drop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    if (!active) {
      cancelAnimation(angle);
      return;
    }
    const sway = { duration: 1700, easing: Easing.inOut(Easing.sin) };
    angle.value = withDelay(
      delay + 160,
      withSequence(
        withSpring(REST_ANGLE, spring.swing),
        withRepeat(
          withSequence(withTiming(REST_ANGLE + 3, sway), withTiming(REST_ANGLE - 2.5, sway)),
          -1,
          true,
        ),
      ),
    );
    return () => cancelAnimation(angle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduced]);

  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, (1 - drop.value) * 3),
    transform: [{ translateY: -dropFrom * drop.value }, { rotate: `${angle.value}deg` }],
  }));

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.next,
          transformOrigin: 'top left',
        },
        style,
        animated,
      ]}
    >
      {children}
    </Animated.View>
  );
}
