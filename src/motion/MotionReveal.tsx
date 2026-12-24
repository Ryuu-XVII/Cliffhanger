import React, { useEffect } from 'react';
import type { ViewProps } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { motionTiming } from './curves';
import { useReducedMotion } from './useReducedMotion';

interface MotionRevealProps extends ViewProps {
  active?: boolean;
  distance?: number;
  /** Horizontal travel, read when the reveal starts. Positive comes from the right. */
  sideways?: () => number;
  initialOpacity?: number;
}

/** Reveals one group without animating its layout or individual children. */
export function MotionReveal({
  active = true,
  distance = 8,
  sideways,
  initialOpacity = 0.84,
  style,
  ...props
}: MotionRevealProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(active && !reduced ? 0 : 1);
  const shift = useSharedValue(0);

  useEffect(() => {
    if (!active || reduced) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    shift.value = sideways?.() ?? 0;
    progress.value = withTiming(1, motionTiming.reveal);
    return () => cancelAnimation(progress);
    // `sideways` is read at the moment of the reveal, not a reason to replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, progress, reduced]);

  const still = distance === 0 && !sideways;
  const animatedStyle = useAnimatedStyle(() => {
    const remaining = 1 - progress.value;
    return {
      opacity: 1 - (1 - initialOpacity) * remaining,
      // No transform at all for a plain fade: screens measure themselves inside one.
      transform: still ? [] : [{ translateX: remaining * shift.value }, { translateY: remaining * distance }],
    };
  });

  return <Animated.View {...props} style={[style, animatedStyle]} />;
}
