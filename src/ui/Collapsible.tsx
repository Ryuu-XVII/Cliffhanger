import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';

import { MotionReveal, motionTiming, useReducedMotion } from '@/motion';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph } from './Icon';
import { Text } from './Text';

/**
 * A disclosure section: one row that opens a block of controls.
 *
 * The body mounts and unmounts rather than animating its height. Animating
 * height from `useAnimatedStyle` forces a Yoga relayout every frame and has
 * already caused a device ANR here once; see __tests__/animatedLayoutProps.
 * The chevron rotates and the body fades into its final layout.
 */
export interface CollapsibleProps {
  title: string;
  /** Shown on the right, e.g. how many filters are on. Hidden when zero. */
  badge?: number;
  /** What is inside, shown while closed. */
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
    <View>
      <Pressable
        onPress={() => setOpen((previous) => !previous)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={badge > 0 ? `${title}, ${badge} active` : title}
        accessibilityHint={open ? 'Collapses this section' : 'Expands this section'}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          marginHorizontal: spacing.gutter,
          padding: 16,
          borderRadius: radii.lg,
          backgroundColor: colors.surfaceContainerLow,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="row">{title}</Text>
          {hint && !open ? <Text variant="small" colour="onSurfaceVariant">{hint}</Text> : null}
        </View>
        {badge > 0 ? <Text variant="row">{badge}</Text> : null}
        <Animated.View style={chevronStyle}>
          <Glyph name="chevron" size={18} color={colors.onSurfaceVariant} />
        </Animated.View>
      </Pressable>

      {open ? <MotionReveal distance={4}>{children}</MotionReveal> : null}
    </View>
  );
}
