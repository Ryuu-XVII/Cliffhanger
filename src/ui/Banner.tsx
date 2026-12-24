import React from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from './Icon';
import { Text } from './Text';

/** One line of status with an optional action: offline, syncing, delays. */
export function Banner({
  icon,
  message,
  actionLabel,
  onPress,
  style,
}: {
  icon: GlyphName;
  message: string;
  actionLabel?: string;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          marginHorizontal: spacing.gutter,
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderRadius: radii.lg,
          backgroundColor: colors.surfaceContainerLow,
        },
        style ?? {},
      ]}
    >
      <Glyph name={icon} color={colors.onSurfaceVariant} />
      <Text variant="small" style={{ flex: 1 }}>{message}</Text>
      {actionLabel && onPress ? (
        <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel={actionLabel}>
          <Text variant="label">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
