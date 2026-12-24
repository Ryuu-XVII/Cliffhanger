import React, { useEffect } from 'react';
import { ActivityIndicator, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';

const STEPS = 4;
const SIZE = 18;
const STRIDE = SIZE + 3;

/** The yellow block rolling along a short ledge and off the end, for as long as it takes. */
export function BlockLoader({ style, label = 'Loading' }: { style?: ViewStyle; label?: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const lap = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    lap.value = withRepeat(withTiming(STEPS, { duration: STEPS * 280, easing: Easing.linear }), -1);
    return () => cancelAnimation(lap);
  }, [lap, reduced]);

  const roller = useAnimatedStyle(() => {
    const index = Math.min(STEPS - 1, Math.floor(lap.value));
    const t = lap.value - index;
    const roll = t * t * (3 - 2 * t);
    const last = index === STEPS - 1;
    return {
      opacity: last ? 1 - Math.max(0, t - 0.5) * 2 : index === 0 ? Math.min(1, t * 4) : 1,
      transform: [
        { translateX: (index + roll) * STRIDE },
        { translateY: last ? 30 * t * t : -Math.sin(roll * Math.PI) * SIZE * 0.21 },
        { rotate: `${(index + roll) * 90}deg` },
      ],
    };
  });

  if (reduced) return <ActivityIndicator color={colors.onSurface} accessibilityLabel={label} style={style} />;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={[{ alignItems: 'center', paddingVertical: 10 }, style]}>
      <View style={{ width: STEPS * STRIDE - 3, height: SIZE + 9 }}>
        {Array.from({ length: STEPS }, (_, index) => (
          <View
            key={index}
            style={{ position: 'absolute', left: index * STRIDE, top: SIZE + 3, width: SIZE, height: 6, borderRadius: 2, backgroundColor: colors.watched }}
          />
        ))}
        <Animated.View style={[{ position: 'absolute', width: SIZE, height: SIZE, borderRadius: 5, backgroundColor: colors.next }, roller]} />
      </View>
    </View>
  );
}
