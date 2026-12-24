import { useSegments } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/motion';
import { useToastStore, type Toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { useTabBarHeight } from './Screen';
import { Text } from './Text';

/**
 * Toasts sit just above the tab bar and never block input (§9 constraint).
 * The Undo action is a real button so screen-reader users can reach it.
 */
const GAP = 14;

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  const insets = useSafeAreaInsets();
  const tabBar = useTabBarHeight();
  const onTabs = useSegments()[0] === '(tabs)';
  const reduced = useReducedMotion();

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { bottom: (onTabs ? tabBar : insets.bottom) + GAP }]}
    >
      {toasts.map((toast) => (
        <ToastRow key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} reduced={reduced} />
      ))}
    </View>
  );
}

function ToastRow({ toast, onDismiss, reduced }: { toast: Toast; onDismiss: () => void; reduced: boolean }) {
  const { colors } = useTheme();
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.duration(220)}
      exiting={reduced ? undefined : FadeOutDown.duration(180)}
      accessibilityLiveRegion="polite"
      style={[styles.toast, { backgroundColor: colors.primary }]}
    >
      <Text variant="row" colour={colors.onPrimary} style={{ flex: 1 }} numberOfLines={3}>
        {toast.message}
      </Text>
      {toast.action ? (
        <Pressable
          onPress={() => {
            toast.action?.onPress();
            onDismiss();
          }}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={toast.action.label}
        >
          <Text variant="button" colour={colors.onPrimary}>{toast.action.label}</Text>
        </Pressable>
      ) : null}
      {toast.action && !reduced ? <Countdown ms={toast.durationMs} /> : null}
    </Animated.View>
  );
}

/** How long the action has left, draining along the bottom edge. */
function Countdown({ ms }: { ms: number }) {
  const { colors } = useTheme();
  const left = useSharedValue(1);
  useEffect(() => {
    left.value = withTiming(0, { duration: ms, easing: Easing.linear });
  }, [left, ms]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleX: left.value }] }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: colors.next, transformOrigin: 'left' },
        animated,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: spacing.gutter, right: spacing.gutter, gap: 8 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
});
