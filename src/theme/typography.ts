import { Platform, type TextStyle } from 'react-native';

/**
 * Fraunces (editorial display) + Geist (UI) + Geist Mono (broadcast metadata:
 * times, countdowns, episode counters), matching the Figma Home redesign.
 * Sizes here are the *base*; `useTypography` scales them with the OS font
 * scale (dynamic type) and clamps the multiplier so layouts never shatter.
 */
export const fontFamily = {
  display: 'Fraunces_400Regular',
  displayItalic: 'Fraunces_400Regular_Italic',
  displaySemibold: 'Fraunces_600SemiBold',
  body: 'Geist_400Regular',
  bodyMedium: 'Geist_500Medium',
  bodySemibold: 'Geist_600SemiBold',
  bodyBold: 'Geist_700Bold',
  mono: 'GeistMono_500Medium',
  monoRegular: 'GeistMono_400Regular',
} as const;

export type TypeToken =
  | 'displayXl'
  | 'displayLg'
  | 'displayLgMobile'
  | 'displayItalic'
  | 'headlineMd'
  | 'headlineSm'
  | 'titleMd'
  | 'bodyLg'
  | 'bodyMd'
  | 'bodySm'
  | 'labelLg'
  | 'labelSm'
  | 'mono'
  | 'monoLg';

export const type: Record<TypeToken, TextStyle> = {
  /** Big editorial moments: stats totals, onboarding. */
  displayXl: {
    fontFamily: fontFamily.display,
    fontSize: 48,
    lineHeight: 50,
    letterSpacing: -1.2,
  },
  /** Screen greeting / title ("Tonight, Adnaan."). */
  displayLg: {
    fontFamily: fontFamily.display,
    fontSize: 38,
    lineHeight: 40,
    letterSpacing: -0.76,
  },
  /** Section heads ("Airing tonight"). */
  displayLgMobile: {
    fontFamily: fontFamily.display,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.4,
  },
  /** Featured titles set in italic on cover art. */
  displayItalic: {
    fontFamily: fontFamily.displayItalic,
    fontSize: 36,
    lineHeight: 38,
    letterSpacing: -0.72,
  },
  headlineMd: {
    fontFamily: fontFamily.display,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
  },
  headlineSm: {
    fontFamily: fontFamily.display,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.2,
  },
  /** List-row titles ("Dandadan"). */
  titleMd: {
    fontFamily: fontFamily.bodySemibold,
    fontSize: 16,
    lineHeight: 21,
  },
  bodyLg: {
    fontFamily: fontFamily.body,
    fontSize: 17,
    lineHeight: 26,
  },
  bodyMd: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
  },
  bodySm: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
  },
  labelLg: {
    fontFamily: fontFamily.bodySemibold,
    fontSize: 15,
    lineHeight: 20,
  },
  labelSm: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  /** Tracked mono caps: overlines, meta, countdown pills. Pair with `uppercase`. */
  mono: {
    fontFamily: fontFamily.mono,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.88,
  },
  /** Airing times in the schedule column. */
  monoLg: {
    fontFamily: fontFamily.mono,
    fontSize: 14,
    lineHeight: 18,
  },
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
    // Fraunces carries tall ascenders; drop Android's extra font padding so
    // tight display leading matches the design instead of drifting.
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
  };
}
