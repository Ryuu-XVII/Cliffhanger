import React, { useEffect } from 'react';
import type { ViewProps } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { spring } from './springs';
import { useReducedMotion } from './useReducedMotion';

export type EnterFrom = 'below' | 'left' | 'right' | 'drop' | 'pop' | 'flip' | 'letter';

/** Later items stop queueing up: nobody should wait for the twentieth row. */
const MAX_STEPS = 9;

/** Start offset, tilt and scale for each entrance. */
const STARTS: Record<EnterFrom, { x: number; y: number; rotate: number; rotateX: number; scale: number }> = {
  below: { x: 0, y: 46, rotate: 0, rotateX: -24, scale: 0.94 },
  left: { x: -70, y: 0, rotate: -5, rotateX: 0, scale: 0.96 },
  right: { x: 90, y: 0, rotate: 5, rotateX: 0, scale: 0.94 },
  drop: { x: 0, y: -120, rotate: -10, rotateX: 0, scale: 1 },
  pop: { x: 0, y: 0, rotate: -14, rotateX: 0, scale: 0.4 },
  letter: { x: 0, y: 34, rotate: 22, rotateX: 0, scale: 0.4 },
  flip: { x: 0, y: 10, rotate: 0, rotateX: -95, scale: 0.9 },
};

/**
 * Springs its children into place. Only transform and opacity move, so it is
 * safe on layout, and under reduced motion it is a plain view.
 */
export function Enter({
  index = 0,
  step = 48,
  delay = 0,
  from = 'below',
  style,
  ...props
}: ViewProps & { index?: number; step?: number; delay?: number; from?: EnterFrom }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  const start = STARTS[from];
  const wait = delay + Math.min(index, MAX_STEPS) * step;

  useEffect(() => {
    if (reduced) {
      progress.value = 1;
      return;
    }
    progress.value = withDelay(wait, withSpring(1, from === 'drop' || from === 'pop' || from === 'letter' ? spring.drop : ENTER_SPRING));
    return () => cancelAnimation(progress);
    // An entrance plays once, for whatever place the item first had.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const animated = useAnimatedStyle(() => {
    const rest = 1 - progress.value;
    return {
      opacity: Math.min(1, progress.value * 1.8),
      transform: [
        { perspective: 700 },
        { translateX: start.x * rest },
        { translateY: start.y * rest },
        { rotateX: `${start.rotateX * rest}deg` },
        { rotateZ: `${start.rotate * rest}deg` },
        { scale: 1 - (1 - start.scale) * rest },
      ],
    };
  });

  return <Animated.View {...props} style={[style, animated]} />;
}

const ENTER_SPRING = { damping: 17, stiffness: 170, mass: 0.8 };
