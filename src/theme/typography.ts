import { Platform, type TextStyle } from 'react-native';

/**
 * Dela Gothic One (titles and numerals) + Zen Kaku Gothic New (everything
 * else), one token per text style in Figma. Both faces carry Japanese, so
 * native titles sit in the same voice as English ones.
 *
 * Sizes here are the *base*; the theme scales them with the OS font scale
 * (dynamic type) and clamps the multiplier so layouts never shatter.
 */
export const fontFamily = {
  display: 'DelaGothicOne_400Regular',
  medium: 'ZenKakuGothicNew_500Medium',
  bold: 'ZenKakuGothicNew_700Bold',
  black: 'ZenKakuGothicNew_900Black',
} as const;

export type TypeToken =
  | 'display'
  | 'displayMd'
  | 'displaySm'
  | 'section'
  | 'row'
  | 'body'
  | 'small'
  | 'button'
  | 'label'
  | 'tab';

function face(family: string, fontSize: number, lineHeight: number): TextStyle {
  return { fontFamily: family, fontSize, lineHeight };
}

export const type: Record<TypeToken, TextStyle> = {
  /** Display/Large */
  display: face(fontFamily.display, 30, 36),
  /** Display/Medium */
  displayMd: face(fontFamily.display, 22, 28),
  /** Display/Small */
  displaySm: face(fontFamily.display, 16, 22),
  /** Title/Section */
  section: face(fontFamily.black, 20, 26),
  /** Title/Row */
  row: face(fontFamily.bold, 16, 22),
  /** Body/Regular */
  body: face(fontFamily.medium, 15, 23),
  /** Body/Small */
  small: face(fontFamily.medium, 13, 18),
  /** Label/Button */
  button: face(fontFamily.black, 16, 22),
  /** Label/Small */
  label: face(fontFamily.bold, 13, 18),
  /** Label/Tab */
  tab: face(fontFamily.bold, 12, 16),
};

/** Dynamic type: honour the OS scale but clamp so the shell stays usable. */
export const MAX_FONT_SCALE = 1.6;
export const MIN_FONT_SCALE = 0.85;

export function scaleType(style: TextStyle, fontScale: number): TextStyle {
  const clamped = Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, fontScale));
  const size = (style.fontSize ?? 16) * clamped;
  const line = (style.lineHeight ?? size * 1.4) * clamped;
  return {
    ...style,
    fontSize: size,
    lineHeight: line,
    // Drop Android's extra font padding so tight display leading matches Figma.
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  };
}
