import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useReducedMotion } from '@/motion';
// The splash is baked in Night, so its continuation is too, whatever the theme.
import { accents, palette } from '@/theme/tokens';

/*
 * The splash mark in dp, worked out from scripts/generate-brand.mjs: `pair(0.8)`
 * on a 256 canvas, shown 180 wide and centred. The first frame here has to land
 * exactly on it, or the handover shows as a double image.
 */
const UNIT = (180 / 256) * 0.8;
const BLOCK = 84 * UNIT;
const STEADY_X = (4 - 112) * UNIT;
const LOOSE_X = (111 - 112) * UNIT;
const TOP = (84 - 135) * UNIT;
const REST_TIP = 14;

/** Once per launch, not once per mount of the root. */
let played = false;

/**
 * Picks up where the splash image stops: the yellow block rocks on
 * its corner, loses its grip and falls, and the ground lifts away behind it. It never
 * takes touches, so nobody is made to wait for it.
 */
export function LaunchCurtain() {
  const reduced = useReducedMotion();
  const [showing, setShowing] = useState(!played);
  useEffect(() => {
    played = true;
  }, []);
  if (!showing || reduced) return null;
  return <Curtain onDone={() => setShowing(false)} />;
}

function Curtain({ onDone }: { onDone: () => void }) {
  const { height } = useWindowDimensions();
  const tip = useSharedValue(REST_TIP);
  const fall = useSharedValue(0);
  const lift = useSharedValue(0);

  useEffect(() => {
    tip.value = withDelay(120, withSequence(
      withTiming(2, { duration: 170, easing: Easing.out(Easing.quad) }),
      withSpring(24, { damping: 6, stiffness: 150 }),
    ));
    fall.value = withDelay(760, withTiming(1, { duration: 520, easing: Easing.in(Easing.quad) }));
    lift.value = withDelay(880, withTiming(1, { duration: 560, easing: Easing.inOut(Easing.cubic) }, () => {
      runOnJS(onDone)();
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const curtain = useAnimatedStyle(() => ({ transform: [{ translateY: -height * 1.05 * lift.value }] }));
  const loose = useAnimatedStyle(() => ({
    transform: [
      // Falls against the lifting curtain, so it leaves by the bottom.
      { translateY: (height * 0.7 + height * lift.value) * fall.value },
      { rotate: `${tip.value + 150 * fall.value}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.curtain, { backgroundColor: palette.background }, curtain]}
    >
      <View style={styles.centre}>
        <View style={[styles.block, { left: STEADY_X, backgroundColor: palette.watched }]} />
        <Animated.View
          style={[styles.block, { left: LOOSE_X, backgroundColor: accents.signal.next, transformOrigin: 'top left' }, loose]}
        >
          <Svg width={BLOCK} height={BLOCK} viewBox="0 0 84 84">
            <Path d="M49 13L66 43L49 73L32 43Z" fill={accents.signal.onNext} />
            <Path d="M22 14L25 23L34 26L25 29L22 38L19 29L10 26L19 23Z" fill={palette.watched} />
          </Svg>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  curtain: { alignItems: 'center', justifyContent: 'center' },
  centre: { width: 0, height: 0 },
  block: { position: 'absolute', top: TOP, width: BLOCK, height: BLOCK, borderRadius: 17 * UNIT },
});
