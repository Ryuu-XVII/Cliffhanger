import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { makeMutable, useAnimatedStyle } from 'react-native-reanimated';

/** 0 with nothing open, 1 with a sheet fully up. Written by `Sheet`, on the UI thread. */
export const sheetDepth = makeMutable(0);

/** The app as a card that tips away and settles back behind whatever opens over it. */
export function DepthStage({ children }: { children: React.ReactNode }) {
  const animated = useAnimatedStyle(() => {
    const depth = sheetDepth.value;
    // No transform at rest: screens measure themselves on the window.
    if (depth === 0) return { borderRadius: 0, transform: [] };
    return {
      borderRadius: 30 * depth,
      transform: [
        { perspective: 1100 },
        { translateY: 16 * depth },
        { rotateX: `${-5 * depth}deg` },
        { scale: 1 - 0.075 * depth },
      ],
    };
  });
  return <Animated.View style={[styles.stage, animated]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ stage: { flex: 1, overflow: 'hidden' } });
