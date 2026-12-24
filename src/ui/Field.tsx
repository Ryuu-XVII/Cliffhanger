import React, { forwardRef, useState } from 'react';
import { Pressable, View, type TextInput, type ViewStyle } from 'react-native';

import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from './Icon';
import { Input, type InputProps } from './Input';
import { Text } from './Text';

export interface FieldProps extends Omit<InputProps, 'style'> {
  /** Visible label above the box. Omit it only when `accessibilityLabel` is set. */
  label?: string;
  icon?: GlyphName;
  /** Password: masked, with a control to reveal it. */
  secure?: boolean;
  /** Offers a clear button while there is text. */
  onClear?: () => void;
  /** Sits on a sheet or panel rather than the page. */
  onSheet?: boolean;
  style?: ViewStyle;
}

/** "Field" in Figma: every single-line input in the app. */
export const Field = forwardRef<TextInput, FieldProps>(function Field(
  { label, icon, secure = false, onClear, onSheet = false, style, value, ...input },
  ref,
) {
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={[{ gap: 6 }, style ?? {}]}>
      {label ? <Text variant="label" colour="onSurfaceVariant">{label}</Text> : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          // minHeight, not height: at the largest OS font size a line of body
          // text is taller than this box, and a fixed height clips it.
          minHeight: 52,
          paddingHorizontal: icon ? 14 : 16,
          borderRadius: radii.lg,
          backgroundColor: onSheet ? colors.surfaceContainerHigh : colors.surfaceContainerLow,
        }}
      >
        {icon ? <Glyph name={icon} size={20} color={colors.onSurfaceVariant} /> : null}
        <Input
          ref={ref}
          accessibilityLabel={label}
          {...input}
          value={value}
          secureTextEntry={secure && !revealed}
          style={{ flex: 1, paddingVertical: 8 }}
        />
        {secure ? (
          <Pressable
            onPress={() => setRevealed((previous) => !previous)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
          >
            <Glyph name="eye" size={20} color={revealed ? colors.onSurface : colors.onSurfaceVariant} />
          </Pressable>
        ) : null}
        {onClear && value ? (
          <Pressable onPress={onClear} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear text">
            <Glyph name="close" size={18} color={colors.onSurfaceVariant} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});
