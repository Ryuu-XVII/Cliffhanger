import { Canvas, createPicture, Picture, Skia } from '@shopify/react-native-skia';
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Easing, runOnJS, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';

import { useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Bursts of tumbling episode blocks. One Skia picture draws every block in a
 * burst, so sixty of them cost one view - and the canvas only exists while
 * something is in the air.
 */
export interface Burst {
  id: number;
  x: number;
  y: number;
  count: number;
  /** 1 is a tap on the log button. */
  power: number;
}

interface BurstState {
  bursts: Burst[];
  add: (burst: Omit<Burst, 'id'>) => void;
  done: (id: number) => void;
}

/** Older bursts give way: fast tapping should not stack canvases without limit. */
const MAX_BURSTS = 3;
let nextId = 0;

export const useBurstStore = create<BurstState>((set, get) => ({
  bursts: [],
  add: (burst) => {
    nextId += 1;
    set({ bursts: [...get().bursts, { ...burst, id: nextId }].slice(-MAX_BURSTS) });
  },
  done: (id) => set({ bursts: get().bursts.filter((burst) => burst.id !== id) }),
}));

/** Throws blocks from a point on screen. */
export function burstAt(x: number, y: number, count = 22, power = 1): void {
  useBurstStore.getState().add({ x, y, count, power });
}

/** Mounted once at the root, above every screen. */
export function BurstHost() {
  const bursts = useBurstStore((state) => state.bursts);
  const done = useBurstStore((state) => state.done);
  const reduced = useReducedMotion();
  if (reduced || bursts.length === 0) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bursts.map((burst) => (
        <BurstCanvas key={burst.id} burst={burst} onDone={() => done(burst.id)} />
      ))}
    </View>
  );
}

const DURATION = 1500;
const GRAVITY = 1500;

export function BurstCanvas({ burst, onDone, delay = 0 }: { burst: Burst; onDone?: () => void; delay?: number }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const time = useSharedValue(0);

  const particles = useMemo(() => {
    const palette = [colors.next, colors.next, colors.watched, colors.unwatched];
    return Array.from({ length: burst.count }, (_, index) => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
      const speed = (260 + Math.random() * 520) * burst.power;
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 13,
        spin: (Math.random() - 0.5) * 1100,
        colour: palette[index % palette.length] as string,
      };
    });
  }, [burst, colors]);

  useEffect(() => {
    const timer = setTimeout(() => {
      time.value = withTiming(1, { duration: DURATION, easing: Easing.linear }, (finished) => {
        if (finished && onDone) runOnJS(onDone)();
      });
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { x, y } = burst;
  const picture = useDerivedValue(() => {
    const t = time.value * (DURATION / 1000);
    return createPicture((canvas) => {
      if (t <= 0) return;
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      for (const item of particles) {
        const px = x + item.vx * t;
        const py = y + item.vy * t + 0.5 * GRAVITY * t * t;
        if (py > height + 40) continue;
        paint.setColor(Skia.Color(item.colour));
        paint.setAlphaf(Math.min(1, (1 - time.value) * 3));
        canvas.save();
        canvas.translate(px, py);
        canvas.rotate(item.spin * t, 0, 0);
        const half = item.size / 2;
        canvas.drawRRect(
          Skia.RRectXY(Skia.XYWHRect(-half, -half, item.size, item.size), item.size * 0.22, item.size * 0.22),
          paint,
        );
        canvas.restore();
      }
    }, Skia.XYWHRect(0, 0, width, height));
  });

  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Picture picture={picture} />
    </Canvas>
  );
}
