import React, { forwardRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { TypeToken } from '@/theme/typography';

/**
 * The only TextInput in the app, for the same reason `Text` is the only Text.
 *
 * Every field used to carry its own `fontFamily` and a hardcoded `fontSize: 16`,
 * which meant the whole interface honoured the OS font-size setting except the
 * parts you actually type into - a large-type user got scaled labels around
 * unscaled inputs. Reading the size from the theme fixes that everywhere at
 * once and keeps a new field from reintroducing it.
 *
 * `allowFontScaling` is off for the same reason it is off in `Text`: the theme
 * has already applied the OS scale, and letting React Native apply it again
 * would multiply it twice.
 */
export interface InputProps extends TextInputProps {
  /** Type token to size the field with. Matches `Text`'s vocabulary. */
  variant?: TypeToken;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  { variant = 'bodyMd', style, ...rest },
  ref,
) {
  const theme = useTheme();

  return (
    <TextInput
      ref={ref}
      allowFontScaling={false}
      placeholderTextColor={theme.colors.outline}
      // Spread after the defaults so a caller can still override either one,
      // and merge `style` last so per-field layout wins over the type token.
      {...rest}
      style={[theme.type[variant], { color: theme.colors.onSurface }, style]}
    />
  );
});
