import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';

import { MotionReveal, motionTiming, useReducedMotion } from '@/motion';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

/**
 * A disclosure section: one row that opens a block of controls.
 *
 * The point is progressive disclosure. A screen that lays every option out at
 * once reads as complicated even when each individual control is simple - the
 * search screen put fifteen filter sections on one scroll, so finding a title
 * by name meant scrolling past all of them.
 *
 * The body mounts and unmounts rather than animating its height. Animating
 * height from `useAnimatedStyle` forces a Yoga relayout every frame and has
 * already caused a device ANR here once; see __tests__/animatedLayoutProps.
 * The chevron rotates and the body fades into its final layout.
 */
export interface CollapsibleProps {
  title: string;
  /** Shown beside the title, e.g. how many filters are on. Hidden when zero. */
  badge?: number;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export function Collapsible({ title, badge = 0, hint, defaultOpen = false, children }: CollapsibleProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(defaultOpen);

  const rotation = useDerivedValue(
    () => (reduced ? (open ? 90 : 0) : withTiming(open ? 90 : 0, motionTiming.reveal)),
    [open, reduced],
  );
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  return (
    <View style={{ marginTop: spacing.md }}>
      <Pressable
        onPress={() => setOpen((previous) => !previous)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={badge > 0 ? `${title}, ${badge} active` : title}
        accessibilityHint={open ? 'Collapses this section' : 'Expands this section'}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginHorizontal: spacing.gutter,
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.md,
          borderRadius: radii.md,
          backgroundColor: colors.surfaceContainerLow,
        }}
      >
        <Animated.View style={chevronStyle}>
          <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceVariant} />
        </Animated.View>

        <Text variant="mono" uppercase style={{ marginLeft: spacing.sm }}>
          {title}
        </Text>

        {badge > 0 ? (
          <View
            style={{
              marginLeft: spacing.sm,
              minWidth: 20,
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: radii.full,
              backgroundColor: colors.primary,
              alignItems: 'center',
            }}
          >
            <Text variant="labelSm" colour={colors.onPrimary}>
              {String(badge)}
            </Text>
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        {hint && !open ? (
          <Text variant="labelSm" colour="onSurfaceVariant" numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </Pressable>

      {open ? (
        <MotionReveal distance={4} style={{ marginTop: spacing.sm }}>
          {children}
        </MotionReveal>
      ) : null}
    </View>
  );
}
