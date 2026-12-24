import { Canvas, Group, Image, makeImageFromView, Skia, type SkImage } from '@shopify/react-native-skia';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Easing, runOnJS, useDerivedValue, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';

/**
 * Changing theme opens the new one like an iris from wherever you tapped. The
 * old screen is a picture held on top, with a growing hole cut through it.
 */
interface RevealState {
  image: SkImage | null;
  x: number;
  y: number;
}

const useRevealStore = create<RevealState>(() => ({ image: null, x: 0, y: 0 }));
let rootRef: React.RefObject<View | null> | null = null;

/** Runs `apply` under the reveal, or directly when no picture can be taken. */
export async function revealTheme(x: number, y: number, apply: () => void): Promise<void> {
  let image: SkImage | null = null;
  try {
    image = rootRef?.current ? await makeImageFromView(rootRef) : null;
  } catch {
    // Some hardware refuses the capture. The theme still changes, just plainly.
  }
  if (image) useRevealStore.setState({ image, x, y });
  // One frame for the picture to be on screen before the colours move under it.
  requestAnimationFrame(() => requestAnimationFrame(apply));
}

export function ThemeRevealRoot({ children }: { children: React.ReactNode }) {
  const ref = useRef<View>(null);
  const image = useRevealStore((state) => state.image);
  useEffect(() => {
    rootRef = ref;
    return () => {
      rootRef = null;
    };
  }, []);
  return (
    <View style={{ flex: 1 }}>
      <View ref={ref} collapsable={false} style={{ flex: 1 }}>{children}</View>
      {image ? <Iris image={image} /> : null}
    </View>
  );
}

function clear() {
  const { image } = useRevealStore.getState();
  useRevealStore.setState({ image: null });
  image?.dispose();
}

function Iris({ image }: { image: SkImage }) {
  const { width, height } = useWindowDimensions();
  const { x, y } = useRevealStore.getState();
  const open = useSharedValue(0);
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));

  useEffect(() => {
    open.value = withDelay(60, withTiming(1, { duration: 720, easing: Easing.inOut(Easing.cubic) }, () => {
      runOnJS(clear)();
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hole = useDerivedValue(() => Skia.Path.Circle(x, y, Math.max(0.1, reach * open.value)));

  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Group clip={hole} invertClip>
        <Image image={image} x={0} y={0} width={width} height={height} fit="fill" />
      </Group>
    </Canvas>
  );
}
