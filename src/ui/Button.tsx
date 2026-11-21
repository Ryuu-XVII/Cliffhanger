import React from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';

import { hairlineStrong, radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'signal';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  /** 56pt hero height, as on the Home "Mark episode watched" action. */
  large?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * Figma buttons: primary is a cream pill with ink type (the one "do it" action
 * on a screen); signal is the vermilion variant; secondary is a translucent
 * cream tint with a hairline; tertiary is a ghost label.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  large = false,
  style,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();

  const tones: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.inverseSurface, fg: colors.inverseOnSurface, border: 'transparent' },
    signal: { bg: colors.primary, fg: colors.onPrimary, border: 'transparent' },
    secondary: { bg: 'rgba(241,233,218,0.12)', fg: colors.onSurface, border: hairlineStrong },
    tertiary: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    danger: { bg: colors.errorContainer, fg: colors.onErrorContainer, border: 'transparent' },
  };

  const tone = tones[variant];
  const inactive = disabled || loading;

  return (
    <PressableScale
      testID={testID}
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      scaleTo={0.97}
      rotateTo={0}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        styles.base,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
          opacity: inactive ? 0.5 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          minHeight: large ? 56 : 48,
          paddingHorizontal: large ? 22 : spacing.lg,
        },
        style ?? {},
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={tone.fg} />
        ) : (
          <>
            {icon}
            <Text
              variant="labelLg"
              colour={tone.fg}
              numberOfLines={1}
              style={[icon ? { marginLeft: 10 } : null, large ? { fontSize: 16 } : null]}
            >
              {label}
            </Text>
          </>
        )}
      </View>
    </PressableScale>
  );
}

/**
 * The round 44pt control from the Figma header (bell, back) and the 56pt
 * companion button beside the hero action.
 */
export function CircleButton({
  onPress,
  accessibilityLabel,
  size = 44,
  tone = 'panel',
  children,
  style,
}: {
  onPress?: () => void;
  accessibilityLabel: string;
  size?: number;
  tone?: 'panel' | 'glass';
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const glass = tone === 'glass';
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.92}
      rotateTo={0}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: glass ? 'rgba(241,233,218,0.12)' : colors.surfaceContainerLow,
          borderWidth: 1,
          borderColor: glass ? 'rgba(241,233,218,0.2)' : colors.surfaceContainerHighest,
        },
        style ?? {},
      ]}
    >
      {children}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.pill,
    paddingVertical: spacing.md - 2,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
