/**
 * Late-night broadcast — design tokens.
 * Mirrors the Figma "Cliffhanger – Home redesign" file: warm ink surfaces, cream
 * type, one vermilion signal colour and an amber for broadcast metadata.
 * Nothing in the app hardcodes a colour; every surface reads from here so
 * themes (F-28) can swap the palette wholesale.
 */

export const palette = {
  surface: '#0e0d0b',
  surfaceDim: '#0e0d0b',
  surfaceBright: '#3a352d',
  surfaceContainerLowest: '#0a0908',
  surfaceContainerLow: '#181612',
  surfaceContainer: '#1c1a16',
  surfaceContainerHigh: '#221f1a',
  surfaceContainerHighest: '#2e2a23',
  onSurface: '#f1e9da',
  onSurfaceVariant: '#968d7c',
  /** Cream - the filled "do it" surface (primary buttons, active tab, selected chip). */
  inverseSurface: '#f1e9da',
  inverseOnSurface: '#0e0d0b',
  outline: '#968d7c',
  outlineVariant: '#2e2a23',
  surfaceTint: '#ff4a24',
  primary: '#ff4a24',
  onPrimary: '#0e0d0b',
  primaryContainer: '#f1e9da',
  onPrimaryContainer: '#0e0d0b',
  inversePrimary: '#c2330f',
  secondary: '#f5b94a',
  onSecondary: '#0e0d0b',
  secondaryContainer: '#3a2c12',
  onSecondaryContainer: '#f5b94a',
  tertiary: '#7fd4c1',
  onTertiary: '#0e0d0b',
  tertiaryContainer: '#ff4a24',
  onTertiaryContainer: '#0e0d0b',
  error: '#ff8a7a',
  onError: '#0e0d0b',
  errorContainer: '#5c1a12',
  onErrorContainer: '#ffdad3',
  primaryFixed: '#ffd9cf',
  primaryFixedDim: '#ff4a24',
  onPrimaryFixed: '#0e0d0b',
  onPrimaryFixedVariant: '#7a1a05',
  secondaryFixed: '#ffe4b0',
  secondaryFixedDim: '#f5b94a',
  onSecondaryFixed: '#0e0d0b',
  onSecondaryFixedVariant: '#6b4a0c',
  tertiaryFixed: '#c8f1e7',
  tertiaryFixedDim: '#7fd4c1',
  onTertiaryFixed: '#0e0d0b',
  onTertiaryFixedVariant: '#1e5c4f',
  background: '#0e0d0b',
  onBackground: '#f1e9da',
  surfaceVariant: '#2e2a23',
  surfaceCharcoal: '#0e0d0b',
  surfaceGlass: 'rgba(24, 22, 18, 0.94)',
  oledBlack: '#000000',
  watchingGreen: '#22C55E',
  planningBlue: '#5B8DEF',
  onHoldYellow: '#EAB308',
  droppedRed: '#EF4444',
} as const;

export type Palette = { [K in keyof typeof palette]: string };

/** OLED black mode (F-28) collapses the tonal layers onto pure black. */
export const oledPalette: Palette = {
  ...palette,
  surface: '#000000',
  surfaceDim: '#000000',
  background: '#000000',
  surfaceCharcoal: '#000000',
  surfaceContainerLowest: '#000000',
  surfaceContainerLow: '#0c0b09',
  surfaceContainer: '#11100d',
  surfaceContainerHigh: '#181612',
  surfaceContainerHighest: '#221f1a',
  surfaceGlass: 'rgba(12, 11, 9, 0.94)',
};

/** Accent overrides (F-28). Keys are stable ids persisted in user settings. */
/**
 * Each accent has to carry `onPrimaryContainer` as well as `onPrimary`.
 *
 * It was previously left to the base palette, which is the amethyst tone - so
 * choosing Sunset or Matcha painted the chip orange or green and then wrote the
 * label on it in dark purple. Contrast happened to survive, but the colour was
 * simply from the wrong theme. Every value here clears AA against the container
 * it sits on (4.5:1 or better).
 */
export const accents = {
  signal: {
    primary: '#ff4a24',
    primaryContainer: '#f1e9da',
    onPrimary: '#0e0d0b',
    onPrimaryContainer: '#0e0d0b',
  },
  amber: {
    primary: '#f5b94a',
    primaryContainer: '#f1e9da',
    onPrimary: '#0e0d0b',
    onPrimaryContainer: '#0e0d0b',
  },
  cyan: {
    primary: '#4cd7f6',
    primaryContainer: '#f1e9da',
    onPrimary: '#0e0d0b',
    onPrimaryContainer: '#0e0d0b',
  },
  matcha: {
    primary: '#a8e6a1',
    primaryContainer: '#f1e9da',
    onPrimary: '#0e0d0b',
    onPrimaryContainer: '#0e0d0b',
  },
} as const;

export type AccentId = keyof typeof accents;

export const spacing = {
  unit: 4,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 40,
  gutter: 20,
  safeMargin: 20,
} as const;

export const radii = {
  sm: 4,
  DEFAULT: 8,
  md: 12,
  lg: 20,
  xl: 30,
  pill: 28,
  full: 9999,
} as const;

/**
 * §"Elevation & Depth" — depth comes from tonal layering plus a 1px top-lit
 * inner border at 10% white, never from drop shadows.
 */
export const elevation = {
  void: palette.oledBlack,
  plate: palette.surfaceCharcoal,
  glass: palette.surfaceGlass,
} as const;

export const hairline = 'rgba(241, 233, 218, 0.10)';
export const hairlineStrong = 'rgba(241, 233, 218, 0.18)';

export const blurIntensity = {
  glass: 20,
  scrim: 40,
} as const;

/** Media aspect ratios. Library cards are 2:3 per DESIGN.md. */
export const aspect = {
  cover: 2 / 3,
  banner: 16 / 9,
} as const;

/**
 * A palette colour at a given alpha, for gradients that have to start or end on
 * a real surface.
 *
 * A scrim written as a literal `rgba(19,19,20,1)` is the Obsidian background
 * hardcoded: under the OLED theme the page behind it is pure black, so the
 * gradient lands on #131314 and leaves a visible seam across the screen. Any
 * fade that meets a themed surface has to be derived from that surface.
 */
export function withAlpha(colour: string, alpha: number): string {
  const hex = colour.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return colour;
  const value = parseInt(hex, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
