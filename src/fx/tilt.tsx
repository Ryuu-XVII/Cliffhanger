import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import { spring, useReducedMotion } from '@/motion';

/**
 * How far the phone has been tipped from however it is normally held, as -1..1
 * on each axis. The baseline drifts towards the current pose, so lying down
 * does not leave everything pinned to one side.
 */
function usePhoneTilt(): { x: SharedValue<number>; y: SharedValue<number> } {
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: 33 });
  const base = useSharedValue<{ x: number; y: number } | null>(null);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  useAnimatedReaction(
    () => sensor.value,
    (gravity) => {
      const from = base.value ?? { x: gravity.x, y: gravity.y };
      const next = { x: from.x + (gravity.x - from.x) * 0.02, y: from.y + (gravity.y - from.y) * 0.02 };
      base.value = next;
      const clamp = (value: number) => Math.max(-1, Math.min(1, value / 3.5));
      x.value += (clamp(gravity.x - next.x) - x.value) * 0.18;
      y.value += (clamp(gravity.y - next.y) - y.value) * 0.18;
    },
  );
  return { x, y };
}

/** Artwork that slides a little behind its frame as the phone moves. */
export function DepthLayer(props: { active: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  // The sensor is only registered while this branch is mounted.
  if (reduced || !props.active) return <Animated.View style={DEPTH_REST}>{props.children}</Animated.View>;
  return <MovingLayer>{props.children}</MovingLayer>;
}

const DEPTH_SCALE = 1.08;
const DEPTH_REST: ViewStyle = { ...StyleSheet.absoluteFill, transform: [{ scale: DEPTH_SCALE }] };

function MovingLayer({ children }: { children: React.ReactNode }) {
  const tilt = usePhoneTilt();
  const animated = useAnimatedStyle(() => ({
    transform: [
      { translateX: tilt.x.value * 14 },
      { translateY: tilt.y.value * -9 },
      { scale: DEPTH_SCALE },
    ],
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, animated]}>{children}</Animated.View>;
}

/**
 * A cover as a foil card. It leans with the phone, follows a finger held on it,
 * and a band of light crosses it as it turns.
 */
export function FoilCard({ width, height, radius, children }: {
  width: number;
  height: number;
  radius: number;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <>{children}</>;
  return <MovingCard width={width} height={height} radius={radius}>{children}</MovingCard>;
}

const MAX_LEAN = 16;

function MovingCard({ width, height, radius, children }: {
  width: number;
  height: number;
  radius: number;
  children: React.ReactNode;
}) {
  const tilt = usePhoneTilt();
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const held = useSharedValue(0);

  // Held rather than dragged, so scrolling past the cover still scrolls.
  const pan = useMemo(() => Gesture.Pan()
    .activateAfterLongPress(140)
    .onStart((event) => {
      held.value = withSpring(1, spring.snappy);
      touchX.value = withSpring((event.x / width) * 2 - 1, spring.snappy);
      touchY.value = withSpring((event.y / height) * 2 - 1, spring.snappy);
    })
    .onUpdate((event) => {
      touchX.value = Math.max(-1.2, Math.min(1.2, (event.x / width) * 2 - 1));
      touchY.value = Math.max(-1.2, Math.min(1.2, (event.y / height) * 2 - 1));
    })
    .onFinalize(() => {
      held.value = withSpring(0, spring.swing);
      touchX.value = withSpring(0, spring.swing);
      touchY.value = withSpring(0, spring.swing);
    }), [width, height, held, touchX, touchY]);

  const card = useAnimatedStyle(() => ({
    transform: [
      { perspective: 620 },
      { rotateY: `${(tilt.x.value * -0.8 + touchX.value) * MAX_LEAN}deg` },
      { rotateX: `${(tilt.y.value * -0.6 - touchY.value) * MAX_LEAN}deg` },
      { scale: 1 + held.value * 0.06 },
    ],
  }));
  const light = useAnimatedStyle(() => {
    const lean = tilt.x.value * -0.8 + touchX.value;
    return {
      opacity: 0.1 + Math.min(0.75, Math.abs(lean) * 0.9),
      transform: [{ translateX: lean * width * 0.9 }, { rotate: '20deg' }],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={card}>
        {children}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}
        >
          <Animated.View style={[{ position: 'absolute', left: -width * 0.2, top: -height * 0.3, width: width * 1.4, height: height * 1.6 }, light]}>
            <LinearGradient
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              colors={FOIL}
              locations={[0, 0.32, 0.44, 0.5, 0.56, 0.68, 1]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const FOIL = [
  'rgba(255,255,255,0)',
  'rgba(76,215,246,0.22)',
  'rgba(255,201,31,0.34)',
  'rgba(255,255,255,0.72)',
  'rgba(255,138,133,0.34)',
  'rgba(168,230,161,0.22)',
  'rgba(255,255,255,0)',
] as const;
