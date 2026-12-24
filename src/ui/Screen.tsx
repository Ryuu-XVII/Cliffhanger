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

let travel = 0;

/** Called by the tab bar, so a screen arrives from the side its tab is on. */
export function setTabDirection(from: number, to: number): void {
  travel = Math.sign(to - from) * 64;
}

function tabTravel(): number {
  return travel;
}

function TabReveal({ children }: { children: React.ReactNode }) {
  const focused = useIsFocused();
  return (
    <MotionReveal active={focused} distance={0} sideways={tabTravel} initialOpacity={0.3} style={styles.root}>
      {children}
    </MotionReveal>
  );
}

/** Icon, label and padding of the tab bar, before the home indicator. */
export const TAB_BAR_CONTENT = 62;
const TAB_BAR_MIN_INSET = 22;

/** Full height of the tab bar: 84 in Figma, taller where the system inset is. */
export function useTabBarHeight(): number {
  const insets = useSafeAreaInsets();
  return TAB_BAR_CONTENT + Math.max(insets.bottom, TAB_BAR_MIN_INSET);
}

/** The tab bar is in the layout, so scrolling content only needs room to end. */
export const TAB_CONTENT_END = 32;

const styles = StyleSheet.create({
  root: { flex: 1 },
});
