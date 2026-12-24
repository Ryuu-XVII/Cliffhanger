import React from 'react';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { useReducedMotion } from '@/motion';

/** Turns a poster towards you as it crosses a rail, like flicking through a rack. */
export function CoverflowItem({ index, stride, inset, scrollX, viewport, children }: {
  index: number;
  stride: number;
  /** Space before the first item. */
  inset: number;
  scrollX: SharedValue<number>;
  viewport: number;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const animated = useAnimatedStyle(() => {
    if (reduced) return { transform: [] };
    const place = (inset + index * stride - scrollX.value) / viewport;
    // Flat through the middle; only what is arriving or leaving turns away.
    return {
      opacity: interpolate(place, [-0.45, -0.1, 0.72, 1.1], [0.35, 1, 1, 0.45], 'clamp'),
      transform: [
        { perspective: 700 },
        { rotateY: `${interpolate(place, [-0.45, 0, 0.62, 1.1], [48, 0, 0, -48], 'clamp')}deg` },
        { scale: interpolate(place, [-0.45, 0, 0.62, 1.1], [0.82, 1, 1, 0.82], 'clamp') },
      ],
    };
  });
  return <Animated.View style={animated}>{children}</Animated.View>;
}
