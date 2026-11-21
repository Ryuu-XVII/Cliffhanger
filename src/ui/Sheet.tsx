import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { motionTiming, timing, useReducedMotion } from '@/motion';
import { hairline, radii, spacing } from '@/theme/tokens';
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
  children: React.ReactNode;
  style?: ViewStyle;
}

export function Sheet({ visible, onClose, title, children, style }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const translateY = useSharedValue(reduced ? 0 : ENTER_OFFSET);
  const wasVisible = useRef(false);

  useLayoutEffect(() => {
    if (!visible || reduced) translateY.value = 0;
    else if (!wasVisible.current) translateY.value = ENTER_OFFSET;
    wasVisible.current = visible;
  }, [visible, reduced, translateY]);

  const close = useCallback(() => {
    if (reduced) {
      onClose();
      return;
    }
    translateY.value = withTiming(height, exitTiming, (finished) => {
      if (finished) runOnJS(onClose)();
    });
  }, [height, onClose, reduced, translateY]);

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetY(12)
    .enabled(!reduced)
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
    }), [height, onClose, reduced, translateY]);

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

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceContainerLow,
                paddingBottom: insets.bottom + spacing.lg,
                borderColor: hairline,
              },
              sheetStyle,
              style ?? {},
            ]}
          >
            <View style={[styles.grabber, { backgroundColor: colors.outlineVariant }]} />
            {title ? (
              <Text variant="headlineMd" style={{ marginBottom: spacing.md }}>
                {title}
              </Text>
            ) : null}
            {/*
              Scrollable, because the sheet is capped at 88% of the screen and
              had no way to reach anything past that. A library with a lot of
              genres, or the merged sort-and-filter sheet, simply had its last
              options clipped off the bottom with no indication they were there.

              `bounces={false}` so a short sheet does not rubber-band against
              the drag-to-dismiss gesture above it.
            */}
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: spacing.sm }}
            >
              {children}
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(14,13,11,0.72)' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    maxHeight: '88%',
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
});
