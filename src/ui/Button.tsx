import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';

import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { burstAt } from '@/fx/burst';
import { Shine } from '@/fx/Shine';

import { useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'log' | 'danger';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /** `log` is the yellow button, reserved for logging the next episode. */
  variant?: ButtonVariant;
  icon?: GlyphName;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();

  const tone = {
    primary: { bg: colors.primary, fg: colors.onPrimary },
    log: { bg: colors.next, fg: colors.onNext },
    secondary: { bg: colors.surfaceContainerHigh, fg: colors.onSurface },
    danger: { bg: colors.surfaceContainerHigh, fg: colors.error },
  }[variant];
  const inactive = disabled || loading;

  return (
    <PressableScale
      testID={testID}
      onPress={
        inactive
          ? undefined
          : (event) => {
              if (variant === 'log') burstAt(event.nativeEvent.pageX, event.nativeEvent.pageY);
              onPress();
            }
      }
      disabled={inactive}
      scaleTo={variant === 'log' ? 0.93 : 0.96}
      rotateTo={0}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        styles.base,
        {
          backgroundColor: tone.bg,
          opacity: inactive ? 0.5 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        style ?? {},
      ]}
    >
      {variant === 'log' && !inactive ? <Shine radius={radii.lg} /> : null}
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={tone.fg} />
        ) : (
          <>
            {icon ? <Glyph name={icon} size={22} color={tone.fg} /> : null}
            <Text variant="button" colour={tone.fg} numberOfLines={1} style={styles.label}>
              {label}
            </Text>
          </>
        )}
      </View>
    </PressableScale>
  );
}

/** The 44pt square control in headers. */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  size = 44,
  active = false,
  disabled = false,
  dot = false,
  style,
}: {
  icon: GlyphName;
  onPress?: () => void;
  accessibilityLabel: string;
  size?: number;
  /** Ink fill, for a control whose panel or filter is on. */
  active?: boolean;
  disabled?: boolean;
  /** Unread marker. */
  dot?: boolean;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.92}
      rotateTo={0}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected: active }}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size > 48 ? radii.lg : radii.art,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: active ? colors.primary : colors.surfaceContainerLow,
          opacity: disabled ? 0.45 : 1,
        },
        style ?? {},
      ]}
    >
      <Ring active={dot}>
        <Glyph name={icon} size={size > 48 ? 24 : 22} color={active ? colors.onPrimary : colors.onSurface} />
      </Ring>
      {dot ? <View style={[styles.dot, { backgroundColor: colors.error }]} /> : null}
    </PressableScale>
  );
}

/** Swings like a struck bell when something unread turns up. */
function Ring({ active, children }: { active: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const swing = useSharedValue(0);
  useEffect(() => {
    if (!active || reduced) return;
    swing.value = withDelay(900, withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 3, stiffness: 260, mass: 0.5 })));
  }, [active, reduced, swing]);
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${swing.value * 28}deg` }] }));
  return <Animated.View style={[{ transformOrigin: 'top' }, animated]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.lg,
    minHeight: 54,
    paddingVertical: 16,
    paddingHorizontal: 22,
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { flexShrink: 1 },
  dot: { position: 'absolute', top: 9, right: 9, width: 8, height: 8, borderRadius: 4 },
});
