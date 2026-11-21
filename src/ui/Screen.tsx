import { useIsFocused } from 'expo-router';
import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MotionReveal } from '@/motion/MotionReveal';
import { useTheme } from '@/theme/ThemeProvider';

/** Level 0 - The Void. Every screen sits on this and nothing else. */
export function Screen({
  style,
  children,
  motion = 'enter',
  ...rest
}: ViewProps & { motion?: 'enter' | 'fade' | 'tab' | 'none' }) {
  const { colors } = useTheme();
  return (
    <View {...rest} style={[styles.root, { backgroundColor: colors.background }, style]}>
      {motion === 'none' ? children : motion === 'tab' ? (
        <TabReveal>{children}</TabReveal>
      ) : (
        <MotionReveal style={styles.root} distance={motion === 'fade' ? 0 : 8}>
          {children}
        </MotionReveal>
      )}
    </View>
  );
}

function TabReveal({ children }: { children: React.ReactNode }) {
  const focused = useIsFocused();
  return (
    <MotionReveal active={focused} distance={6} style={styles.root}>
      {children}
    </MotionReveal>
  );
}

/** Height of the floating tab dock plus the breathing room above it. */
const TAB_DOCK_HEIGHT = 68 + 12 + 40;

/** Bottom padding that clears the floating tab dock plus the home indicator. */
export function useTabBarClearance(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_DOCK_HEIGHT;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
