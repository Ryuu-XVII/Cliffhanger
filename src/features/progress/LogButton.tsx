import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { readJson, writeJson } from '@/api/kv';
import { burstAt } from '@/fx/burst';
import { Shine } from '@/fx/Shine';
import { haptics, spring, useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { chargeDelay } from './charge';

const HOLD_MS = 320;
const LEARNED_KEY = 'hint:hold-to-log';

/**
 * The yellow button. A tap logs one episode. Holding it charges: the count
 * climbs, faster and faster, the button fills and shakes, and letting go logs
 * the lot. It stops at the last episode that is actually out.
 */
export function LogButton({ noun, next, available, onLog, style, hint = false }: {
  noun: string;
  /** The first episode this would log. */
  next: number;
  /** How many can be logged from here. */
  available: number;
  onLog: (count: number) => void;
  style?: ViewStyle;
  /** Teaches the hold underneath, until it has been used once. */
  hint?: boolean;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const counting = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [learned, setLearned] = useState(() => readJson<boolean>(LEARNED_KEY) === true);

  const press = useSharedValue(0);
  const charge = useSharedValue(0);
  const shake = useSharedValue(0);
  const limit = Math.max(1, available);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const climb = useCallback(() => {
    if (counting.current >= limit) {
      haptics.bump();
      return;
    }
    counting.current += 1;
    setCount(counting.current);
    haptics.tick();
    charge.value = withSpring(counting.current / limit, spring.snappy);
    timer.current = setTimeout(climb, chargeDelay(counting.current));
  }, [charge, limit]);

  const begin = () => {
    if (limit < 2) return;
    counting.current = 1;
    if (!reduced) shake.value = withRepeat(withSequence(withTiming(1, { duration: 38 }), withTiming(-1, { duration: 38 })), -1, true);
    climb();
  };

  const release = (event: GestureResponderEvent) => {
    press.value = withSpring(0, spring.pop);
    const total = counting.current;
    if (total === 0) return;
    stop();
    counting.current = 0;
    setCount(0);
    shake.value = withTiming(0, { duration: 60 });
    charge.value = withTiming(0, { duration: 260 });
    if (!learned) {
      writeJson(LEARNED_KEY, true);
      setLearned(true);
    }
    burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY, Math.min(80, 22 + total * 5), Math.min(1.8, 1 + total * 0.06));
    haptics.celebrate();
    onLog(total);
  };

  const body = useAnimatedStyle(() => ({
    transform: [
      { translateX: shake.value * (0.8 + charge.value * 3.6) },
      { rotate: `${shake.value * charge.value * 0.9}deg` },
      { scale: 1 - press.value * 0.06 + charge.value * 0.05 },
    ],
  }));
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, charge.value) }] }));

  const last = next + count - 1;
  const label = count > 1 ? `Let go to log ${next} to ${last}` : `Log ${noun} ${next}`;

  return (
    <View style={style}>
      <Pressable
        onPressIn={() => {
          press.value = withTiming(1, { duration: 80 });
        }}
        onPress={(event) => {
          burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY);
          haptics.tick();
          onLog(1);
        }}
        onLongPress={begin}
        delayLongPress={HOLD_MS}
        onPressOut={release}
        accessibilityRole="button"
        accessibilityLabel={`Log ${noun} ${next}`}
        accessibilityHint={limit > 1 ? `Hold to log several ${noun}s` : undefined}
      >
        <Animated.View style={[styles.button, { backgroundColor: colors.next }, body]}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: colors.onNext }, fill]} />
          {count === 0 ? <Shine radius={radii.lg} /> : null}
          <Glyph name="plus" size={22} color={colors.onNext} />
          <Text variant="button" colour={colors.onNext} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</Text>
        </Animated.View>
      </Pressable>
      {hint && !learned && limit > 1 ? (
        <Text variant="small" colour="onSurfaceVariant" align="center" style={{ paddingTop: 6 }}>
          Hold to log several at once
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    paddingHorizontal: 16,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  fill: { opacity: 0.2, transformOrigin: 'left' },
});
