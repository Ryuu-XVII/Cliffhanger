import { Canvas, createPicture, Picture, Skia } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';

import { haptics } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

/** Every pair is tested each frame, so the pile has a ceiling. */
export const MAX_PILE = 44;
const HEIGHT = 190;
const GRAVITY = 1500;
const ITERATIONS = 3;
/** Frames of near-stillness before the simulation goes to sleep. */
const SLEEP_FRAMES = 45;

interface Body {
  x: number;
  y: number;
  /** Previous position: velocity is the difference. */
  px: number;
  py: number;
  angle: number;
  r: number;
  colour: string;
}

/**
 * One block per title, dropped in a heap that obeys the phone: tilt it and they
 * slide, tap and they scatter, drag through them and they get shoved aside.
 * It sleeps when nothing moves, so sitting on the screen costs nothing.
 */
export function BlockPile({ colours, label }: { colours: string[]; label: string }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  return (
    <View
      accessible
      accessibilityLabel={label}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      style={{ height: HEIGHT, borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surfaceContainerLow }}
    >
      {width > 0 ? <Simulation key={`${width}:${colours.length}`} width={width} colours={colours} /> : null}
    </View>
  );
}

function Simulation({ width, colours }: { width: number; colours: string[] }) {
  const focused = useIsFocused();
  const [awake, setAwake] = useState(true);
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: 50 });

  const seed = useMemo<Body[]>(() => {
    // Bigger blocks for a small library, so three titles still make a pile.
    const base = Math.max(9, Math.min(19, Math.sqrt((width * HEIGHT * 0.4) / Math.max(1, colours.length)) / 2));
    return colours.map((colour, index) => {
      const r = base * (0.82 + ((index * 37) % 10) / 28);
      const x = r + ((index * 71) % Math.max(1, Math.round(width - r * 2)));
      const y = -30 - index * base * 0.9;
      return { x, y, px: x - ((index % 5) - 2) * 0.6, py: y, angle: (index * 47) % 90, r, colour };
    });
    // Recolouring on a theme change should not drop the pile again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, colours.length]);

  const bodies = useSharedValue(seed);
  const tick = useSharedValue(0);
  const still = useSharedValue(0);
  const down = useSharedValue({ x: 0, y: 1 });
  const wake = useCallback(() => setAwake(true), []);
  const sleep = useCallback(() => setAwake(false), []);

  useAnimatedReaction(
    () => sensor.value,
    (reading) => {
      const size = Math.hypot(reading.x, reading.y, reading.z) || 1;
      // The two platforms report gravity with opposite signs.
      const sign = Platform.OS === 'ios' ? 1 : -1;
      const next = { x: (sign * reading.x) / size, y: Math.max(0.35, (-sign * reading.y) / size) };
      const moved = Math.abs(next.x - down.value.x) + Math.abs(next.y - down.value.y);
      if (moved > 0.05) {
        down.value = next;
        still.value = 0;
        runOnJS(wake)();
      }
    },
  );

  const frame = useFrameCallback((info) => {
    const dt = Math.min(1 / 40, (info.timeSincePreviousFrame ?? 16) / 1000);
    const all = bodies.value;
    const pull = down.value;
    let motion = 0;

    for (const body of all) {
      const vx = (body.x - body.px) * 0.987;
      const vy = (body.y - body.py) * 0.987;
      body.px = body.x;
      body.py = body.y;
      body.x += vx + pull.x * GRAVITY * dt * dt;
      body.y += vy + pull.y * GRAVITY * dt * dt;
      body.angle += (vx / body.r) * 38;
      motion += Math.abs(vx) + Math.abs(vy);
    }
    for (let pass = 0; pass < ITERATIONS; pass += 1) {
      for (let i = 0; i < all.length; i += 1) {
        const a = all[i]!;
        for (let j = i + 1; j < all.length; j += 1) {
          const b = all[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const reach = a.r + b.r;
          const distance = dx * dx + dy * dy;
          if (distance >= reach * reach || distance === 0) continue;
          const length = Math.sqrt(distance);
          const push = ((reach - length) / length) * 0.5;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
        // Walls and floor. The top is open: that is where they come from.
        if (a.x < a.r) a.x = a.r;
        else if (a.x > width - a.r) a.x = width - a.r;
        if (a.y > HEIGHT - a.r) {
          a.y = HEIGHT - a.r;
          a.px += (a.x - a.px) * 0.12;
        }
      }
    }
    tick.value += 1;

    still.value = motion < all.length * 0.09 ? still.value + 1 : 0;
    if (still.value > SLEEP_FRAMES) {
      still.value = 0;
      runOnJS(sleep)();
    }
  }, false);

  useEffect(() => {
    frame.setActive(focused && awake);
  }, [focused, awake, frame]);

  const gesture = useMemo(() => {
    const shove = (x: number, y: number, dx: number, dy: number, reach: number, power: number) => {
      'worklet';
      for (const body of bodies.value) {
        const ox = body.x - x;
        const oy = body.y - y;
        const distance = Math.hypot(ox, oy) || 1;
        if (distance > reach) continue;
        const force = (1 - distance / reach) * power;
        body.px -= (ox / distance) * force + dx;
        body.py -= (oy / distance) * force + dy;
      }
      still.value = 0;
      runOnJS(wake)();
    };
    const poke = Gesture.Tap().onEnd((event) => {
      shove(event.x, event.y, 0, 9, 130, 19);
      runOnJS(haptics.bump)();
    });
    // Sideways only, so the page still scrolls when a finger lands here.
    const sweep = Gesture.Pan()
      .activeOffsetX([-10, 10])
      .failOffsetY([-14, 14])
      .onChange((event) => {
        shove(event.x, event.y, event.changeX * 0.25, event.changeY * 0.25, 52, 3.4);
      });
    return Gesture.Exclusive(sweep, poke);
  }, [bodies, still, wake]);

  const picture = useDerivedValue(() => {
    // Reading the tick is what ties a redraw to each step.
    const step = tick.value;
    return createPicture((canvas) => {
      if (step < 0) return;
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      for (const [index, body] of bodies.value.entries()) {
        if (body.y < -body.r * 2) continue;
        const side = body.r * 1.86;
        paint.setColor(Skia.Color(colours[index] ?? body.colour));
        canvas.save();
        canvas.translate(body.x, body.y);
        canvas.rotate(body.angle, 0, 0);
        canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(-side / 2, -side / 2, side, side), side * 0.2, side * 0.2), paint);
        canvas.restore();
      }
    }, Skia.XYWHRect(0, 0, width, HEIGHT));
  });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={{ width, height: HEIGHT }}>
        <Canvas style={{ width, height: HEIGHT }}>
          <Picture picture={picture} />
        </Canvas>
      </Animated.View>
    </GestureDetector>
  );
}
