import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, RefreshControl, StyleSheet, useWindowDimensions, View, type ScrollViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { burstAt } from '@/fx/burst';
import { haptics, useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/** Travel that arms the refresh, and where the page rests while it runs. */
const THRESHOLD = 92;
const REST = 96;
/** The page follows the finger less and less, so it feels attached to something. */
const RESISTANCE = 0.55;
const MAX_PULL = 170;
const SETTLE = { damping: 19, stiffness: 190, mass: 0.8 };
/** Fast responses still get one readable moment instead of a flash. */
const MIN_MS = 900;

type Refresh = () => Promise<unknown> | void;

function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setEnabled).catch(() => undefined);
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => listener.remove();
  }, []);
  return enabled;
}

/** What a scrollable inside `Refreshable` has to be given. */
export interface RefreshableProps {
  refreshControl?: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
  overScrollMode?: 'never';
  bounces?: boolean;
}

/**
 * Pull to refresh, drawn as the episode ledge. Pulling lays the ledge and tips
 * the yellow block; letting go sends it rolling along until the work is done.
 *
 * The platform's own control is used instead under reduced motion and with a
 * screen reader, where it already does the right thing.
 */
export function Refreshable({ onRefresh, scrollY, children }: {
  onRefresh: Refresh;
  /** Must be written by the scrollable's scroll handler. */
  scrollY: SharedValue<number>;
  /** Must return the scrollable itself, not a wrapper around it. */
  children: (props: RefreshableProps) => React.ReactElement;
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const plain = [useReducedMotion(), useScreenReader()].some(Boolean);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const frame = useRef<View>(null);

  const pull = useSharedValue(0);
  const spinning = useSharedValue(false);
  const startY = useSharedValue(0);
  const startX = useSharedValue(0);

  // Swapping between the two versions remounts the scrollable back at the top,
  // which sends no scroll event, so the offset has to be told.
  useEffect(() => {
    scrollY.value = 0;
  }, [plain, scrollY]);

  const run = useCallback(() => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    haptics.bump();
    const started = Date.now();
    void Promise.resolve().then(onRefresh).catch(() => undefined).finally(() => {
      const wait = plain ? 0 : Math.max(0, MIN_MS - (Date.now() - started));
      setTimeout(() => {
        running.current = false;
        setBusy(false);
        if (plain) return;
        frame.current?.measureInWindow((_x, y) => burstAt(width / 2, y + REST / 2, 18, 0.7));
        spinning.value = false;
        pull.value = withSpring(0, SETTLE);
      }, wait);
    });
  }, [onRefresh, plain, pull, spinning, width]);

  // A tick at the point of no return, felt before the finger lifts.
  useAnimatedReaction(
    () => pull.value >= THRESHOLD && !spinning.value,
    (armed, before) => {
      if (armed && before === false) runOnJS(haptics.press)();
    },
  );

  const gesture = useMemo(() => {
    const native = Gesture.Native();
    const pan = Gesture.Pan()
      .manualActivation(true)
      .onTouchesDown((event) => {
        startY.value = event.allTouches[0]?.absoluteY ?? 0;
        startX.value = event.allTouches[0]?.absoluteX ?? 0;
      })
      .onTouchesMove((event, state) => {
        const touch = event.allTouches[0];
        if (!touch || pull.value > 0) return;
        const down = touch.absoluteY - startY.value;
        const across = Math.abs(touch.absoluteX - startX.value);
        // Only a downward drag from the very top is ours. The rest is scrolling.
        if (scrollY.value > 1 || spinning.value || down < -6 || across > 14) state.fail();
        else if (down > 8 && down > across * 1.4) state.activate();
      })
      .onUpdate((event) => {
        const eased = Math.max(0, event.translationY) * RESISTANCE;
        pull.value = MAX_PULL * (1 - Math.exp(-eased / MAX_PULL)) * 1.25;
      })
      .onEnd(() => {
        if (pull.value >= THRESHOLD) {
          spinning.value = true;
          pull.value = withSpring(REST, SETTLE);
          runOnJS(run)();
        }
      })
      .onFinalize(() => {
        if (!spinning.value) pull.value = withSpring(0, SETTLE);
      })
      .simultaneousWithExternalGesture(native);
    return { native, pan };
  }, [pull, run, scrollY, spinning, startX, startY]);

  const page = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));

  if (plain) {
    return (
      <>
        {children({
          refreshControl: (
            <RefreshControl
              refreshing={busy}
              onRefresh={run}
              tintColor={colors.onSurface}
              colors={[colors.onPrimary]}
              progressBackgroundColor={colors.primary}
            />
          ),
        })}
      </>
    );
  }

  return (
    <View ref={frame} collapsable={false} style={styles.frame}>
      <RollingLedge pull={pull} busy={busy} />
      <GestureDetector gesture={gesture.pan}>
        <Animated.View collapsable={false} style={[styles.page, { backgroundColor: colors.background }, page]}>
          {/* Straight onto the scrollable: a view in between would take its touches. */}
          <GestureDetector gesture={gesture.native}>
            {children({ overScrollMode: 'never', bounces: false })}
          </GestureDetector>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const STEPS = 5;
const BLOCK = 24;
const GAP = 4;
const STRIDE = BLOCK + GAP;
const ROLLER = 24;
/** One roll per block, then the drop off the end. */
const LAP = STEPS;
const ROLL_MS = 270;

/** The ledge behind the page. Everything it does is a function of the pull. */
function RollingLedge({ pull, busy }: { pull: SharedValue<number>; busy: boolean }) {
  const { colors } = useTheme();
  const lap = useSharedValue(0);

  useEffect(() => {
    if (!busy) return;
    lap.value = 0;
    lap.value = withRepeat(withTiming(LAP, { duration: LAP * ROLL_MS, easing: Easing.linear }), -1);
    return () => {
      cancelAnimation(lap);
      lap.value = 0;
    };
  }, [busy, lap]);

  const scene = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [8, 40], [0, 1], 'clamp'),
    transform: [
      { translateY: interpolate(pull.value, [0, REST], [-20, 0], 'clamp') },
      { scale: interpolate(pull.value, [0, REST, MAX_PULL], [0.7, 1, 1.12], 'clamp') },
    ],
  }));

  const roller = useAnimatedStyle(() => {
    if (!busy) {
      // Waiting on the first block, leaning further the harder it is pulled.
      const lean = interpolate(pull.value, [30, THRESHOLD, MAX_PULL], [0, 20, 38], 'clamp');
      return {
        opacity: 1,
        transform: [
          { translateX: 0 },
          { translateY: interpolate(pull.value, [20, 70], [-26, 0], 'clamp') },
          { rotate: `${lean}deg` },
        ],
      };
    }
    const index = Math.floor(lap.value);
    const t = lap.value - index;
    // Slow over the balance point and quick on the way down, like a real tumble.
    const roll = t * t * (3 - 2 * t);
    const last = index >= STEPS - 1;
    return {
      opacity: last ? 1 - Math.max(0, t - 0.55) / 0.45 : index === 0 ? Math.min(1, 0.25 + t * 4) : 1,
      transform: [
        { translateX: (index + roll) * STRIDE },
        // Rises on its corner as it turns; past the end there is nothing under it.
        { translateY: last ? 44 * t * t : -Math.sin(roll * Math.PI) * ROLLER * 0.21 },
        { rotate: `${(index + roll) * 90}deg` },
      ],
    };
  });

  return (
    <View style={styles.well} pointerEvents="none" accessibilityLiveRegion="polite" accessibilityLabel={busy ? 'Refreshing' : undefined}>
      <Animated.View style={[styles.scene, scene]}>
        <View style={{ width: STEPS * STRIDE - GAP, height: ROLLER + 12 }}>
          {Array.from({ length: STEPS }, (_, index) => (
            <LedgeStep key={index} index={index} pull={pull} colour={colors.watched} />
          ))}
          <Animated.View style={[styles.roller, { backgroundColor: colors.next }, roller]} />
        </View>
        <PullLabel pull={pull} busy={busy} />
      </Animated.View>
    </View>
  );
}

/** One block of ground, laid as the pull reaches it. */
function LedgeStep({ index, pull, colour }: { index: number; pull: SharedValue<number>; colour: string }) {
  const animated = useAnimatedStyle(() => {
    const laid = interpolate(pull.value, [14 + index * 13, 36 + index * 13], [0, 1], 'clamp');
    return { opacity: laid, transform: [{ translateY: (1 - laid) * 18 }, { scaleX: 0.3 + laid * 0.7 }] };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: index * STRIDE, top: ROLLER + 3, width: BLOCK, height: 9, borderRadius: 3, backgroundColor: colour },
        animated,
      ]}
    />
  );
}

type Phase = 'pull' | 'armed';

function PullLabel({ pull, busy }: { pull: SharedValue<number>; busy: boolean }) {
  const [phase, setPhase] = useState<Phase>('pull');
  // Stays true while the page slides back, so it does not offer to refresh again.
  const [finished, setFinished] = useState(false);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) setFinished(true);
    wasBusy.current = busy;
  }, [busy]);

  useAnimatedReaction(
    () => (pull.value < 6 ? 0 : pull.value < THRESHOLD ? 1 : 2),
    (zone, before) => {
      if (zone === before) return;
      if (zone === 0) runOnJS(setFinished)(false);
      runOnJS(setPhase)(zone === 2 ? 'armed' : 'pull');
    },
  );

  const label = busy
    ? 'Refreshing'
    : finished ? 'Up to date' : phase === 'armed' ? 'Let go to refresh' : 'Pull to refresh';
  return <Text variant="tab" colour="onSurfaceVariant">{label}</Text>;
}

export interface PullToRefreshProps extends Omit<ScrollViewProps, 'refreshControl'> {
  onRefresh: Refresh;
  /** Written with the scroll offset, for artwork that moves against it. */
  scrollY?: SharedValue<number>;
  children: React.ReactNode;
}

/** A scroll view with pull to refresh. Lists use `Refreshable` directly. */
export function PullToRefresh({ onRefresh, scrollY, style, ...rest }: PullToRefreshProps) {
  const own = useSharedValue(0);
  const offset = scrollY ?? own;
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.value = event.contentOffset.y;
  });
  return (
    <Refreshable onRefresh={onRefresh} scrollY={offset}>
      {(props) => (
        <Animated.ScrollView {...rest} {...props} onScroll={onScroll} scrollEventThrottle={16} style={[{ flex: 1 }, style]} />
      )}
    </Refreshable>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  page: { flex: 1 },
  well: { position: 'absolute', left: 0, right: 0, top: 0, height: REST, alignItems: 'center', justifyContent: 'center' },
  scene: { alignItems: 'center', gap: 6 },
  roller: { position: 'absolute', left: 0, top: 0, width: ROLLER, height: ROLLER, borderRadius: 6 },
});
