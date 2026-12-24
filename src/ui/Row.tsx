import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from './Icon';
import { Text } from './Text';
import { Toggle } from './Toggle';

/** "Menu row" in Figma. One implementation, used by every list screen. */
export function Row({
  icon,
  label,
  hint,
  onPress,
  destructive = false,
  trailing,
}: {
  icon: GlyphName;
  label: string;
  hint?: string;
  onPress?: () => void;
  destructive?: boolean;
  trailing?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const tint = destructive ? colors.error : colors.onSurface;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 64,
        paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Glyph name={icon} color={tint} />
      <View style={{ flex: 1 }}>
        <Text variant="row" colour={tint}>{label}</Text>
        {hint ? <Text variant="small" colour="onSurfaceVariant" numberOfLines={2}>{hint}</Text> : null}
      </View>
      {/* No chevron on an info-only row, so it never reads as a dead link. */}
      {trailing ?? (onPress ? <Glyph name="chevron" size={18} color={colors.onSurfaceVariant} /> : null)}
    </Pressable>
  );
}

/** A label, an explanation and a switch. The whole row is the target. */
export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="row">{label}</Text>
        {hint ? <Text variant="small" colour="onSurfaceVariant">{hint}</Text> : null}
      </View>
      <Toggle value={value} />
    </Pressable>
  );
}

/** Label on the left, plain value on the right. */
export function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16 }}>
      <Text variant="body" colour="onSurfaceVariant" style={{ flex: 1 }}>{label}</Text>
      <Text variant="body" align="right" style={{ flexShrink: 1 }}>{value}</Text>
    </View>
  );
}
