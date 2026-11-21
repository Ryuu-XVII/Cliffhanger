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
  initialOpacity?: number;
}

/** Reveals one group without animating its layout or individual children. */
export function MotionReveal({
  active = true,
  distance = 8,
  initialOpacity = 0.84,
  style,
  ...props
}: MotionRevealProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(active && !reduced ? 0 : 1);

  useEffect(() => {
    if (!active || reduced) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, motionTiming.reveal);
    return () => cancelAnimation(progress);
  }, [active, progress, reduced]);

  const animatedStyle = useAnimatedStyle(() => {
    const remaining = 1 - progress.value;
    return {
      opacity: 1 - (1 - initialOpacity) * remaining,
      transform: distance === 0 ? [] : [{ translateY: remaining * distance }],
    };
  });

  return <Animated.View {...props} style={[style, animatedStyle]} />;
}
