import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sheetDepth } from '@/fx/sheetDepth';
import { motionTiming, timing, useReducedMotion } from '@/motion';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/**
 * A physics-based bottom sheet. The drag tracks the finger one-to-one and the
 * dismiss decision uses velocity, not just distance, so a quick flick closes it
 * the way the platform sheets do.
 */
/** Drag distance (px) past which releasing dismisses the sheet. */
const DISMISS_DISTANCE = 120;
/** Flick speed (px/s) that dismisses regardless of how far the sheet moved. */
const DISMISS_VELOCITY = 900;
const ENTER_OFFSET = 48;
const exitTiming = { ...timing.fast, duration: 200 };

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** Pinned under the title, above what scrolls: a search box, say. */
  header?: React.ReactNode;
  /** Pinned at the bottom. */
  footer?: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Holds one height, for content that grows and shrinks as you type. */
  tall?: boolean;
  children: React.ReactNode;
  style?: ViewStyle;
}

export function Sheet({ visible, onClose, title, header, footer, tall = false, children, style }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const translateY = useSharedValue(reduced ? 0 : ENTER_OFFSET);
  const wasVisible = useRef(false);
  const scrolled = useSharedValue(0);

  useLayoutEffect(() => {
    if (!visible || reduced) translateY.value = 0;
    else if (!wasVisible.current) translateY.value = ENTER_OFFSET;
    wasVisible.current = visible;
    if (!visible) scrolled.value = 0;
  }, [visible, reduced, translateY, scrolled]);

  const close = useCallback(() => {
    if (reduced) {
      onClose();
      return;
    }
    translateY.value = withTiming(height, exitTiming, (finished) => {
      if (finished) runOnJS(onClose)();
    });
  }, [height, onClose, reduced, translateY]);

  /*
   * The sheet and its content share one finger. A downward drag moves the sheet
   * only when it starts above the content, or when the content is already at the
   * top; otherwise it scrolls. Without that, scrolling back up closed the sheet.
   */
  const contentTop = useSharedValue(0);
  const start = useSharedValue({ x: 0, y: 0, above: false });
  const onScroll = useAnimatedScrollHandler((event) => {
    scrolled.value = event.contentOffset.y;
  });

  const gestures = useMemo(() => {
    const native = Gesture.Native();
    const drag = Gesture.Pan()
      .manualActivation(true)
      .enabled(!reduced)
      .onTouchesDown((event) => {
        const touch = event.allTouches[0];
        if (touch) start.value = { x: touch.absoluteX, y: touch.absoluteY, above: touch.y < contentTop.value };
      })
      .onTouchesMove((event, state) => {
        const touch = event.allTouches[0];
        if (!touch || translateY.value > 0) return;
        const down = touch.absoluteY - start.value.y;
        const across = Math.abs(touch.absoluteX - start.value.x);
        if (down < -6 || across > 14 || (!start.value.above && scrolled.value > 1)) state.fail();
        else if (down > 10) state.activate();
      })
      .onUpdate((event) => {
        translateY.value = Math.max(0, event.translationY);
      })
      .onEnd((event, succeeded) => {
        const shouldClose =
          succeeded && (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY);
        if (shouldClose) {
          translateY.value = withTiming(height, exitTiming, (finished) => {
            if (finished) runOnJS(onClose)();
          });
        } else {
          translateY.value = withTiming(0, motionTiming.sheet);
        }
      })
      .simultaneousWithExternalGesture(native);
    return { native, drag };
  }, [contentTop, height, onClose, reduced, scrolled, start, translateY]);

  // The app behind leans back as the sheet rises, and follows it down again.
  const raised = useSharedValue(0);
  useAnimatedReaction(
    () => raised.value * (1 - Math.min(1, Math.max(0, translateY.value) / (height * 0.5))),
    (depth) => {
      if (!reduced && visible) sheetDepth.value = depth;
    },
    [visible, reduced, height],
  );
  useEffect(() => {
    if (!visible || reduced) return;
    raised.value = withTiming(1, motionTiming.sheet);
    return () => {
      raised.value = 0;
      sheetDepth.value = withTiming(0, { duration: 220 });
    };
  }, [visible, reduced, raised]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, translateY.value) }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 1 - Math.min(1, Math.max(0, translateY.value) / (height * 0.6)),
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onShow={() => {
        if (!reduced) translateY.value = withTiming(0, motionTiming.sheet);
      }}
      onRequestClose={close}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
        </Pressable>

        {/* Lifts the sheet above the keyboard, and shortens a tall one to fit. */}
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={styles.root}>
        <GestureDetector gesture={gestures.drag}>
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceContainerLow,
                paddingBottom: Math.max(insets.bottom + 12, 34),
              },
              tall ? { height: '82%' } : null,
              sheetStyle,
              style ?? {},
            ]}
          >
            <View style={[styles.grabber, { backgroundColor: colors.unwatched }]} />
            {title ? (
              <Text variant="section" style={{ marginBottom: 14 }}>
                {title}
              </Text>
            ) : null}
            {header}
            {/* Capped at 88% of the screen, so anything longer has to scroll. */}
            <GestureDetector gesture={gestures.native}>
              <Animated.ScrollView
                onLayout={(event) => {
                  contentTop.value = event.nativeEvent.layout.y;
                }}
                onScroll={onScroll}
                scrollEventThrottle={16}
                bounces={false}
                overScrollMode="never"
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                style={tall ? { flex: 1 } : { flexGrow: 0 }}
                contentContainerStyle={{ paddingBottom: spacing.sm }}
              >
                {children}
              </Animated.ScrollView>
            </GestureDetector>
            {footer ? (
              <View style={{ paddingTop: 12 }}>{typeof footer === 'function' ? footer(close) : footer}</View>
            ) : null}
          </Animated.View>
        </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(5,10,23,0.72)' },
  sheet: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.gutter,
    paddingTop: 10,
    maxHeight: '88%',
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
});
