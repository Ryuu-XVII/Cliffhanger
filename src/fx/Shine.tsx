import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/motion';

const BAND = 70;
const COLOURS = ['rgba(255,255,255,0)', 'rgba(255,255,255,0.55)', 'rgba(255,255,255,0)'] as const;

/** A band of light that crosses the log button every few seconds. */
export function Shine({ radius }: { radius: number }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    sweep.value = withRepeat(
      withSequence(
        withDelay(3200, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })),
        withTiming(0, { duration: 0 }),
      ),
      -1,
    );
    return () => cancelAnimation(sweep);
  }, [reduced, sweep]);

  const band = useAnimatedStyle(() => ({
    transform: [{ translateX: -BAND * 1.5 + sweep.value * (width + BAND * 3) }, { rotate: '18deg' }],
  }));

  if (reduced) return null;
  return (
    <View
      pointerEvents="none"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}
    >
      <Animated.View style={[{ position: 'absolute', top: -30, bottom: -30, width: BAND }, band]}>
        <LinearGradient colors={COLOURS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}
