/**
 * Episode ledge - design tokens.
 * Mirrors the "Color" variables in the Figma file "Cliffhanger – UI redesign v2".
 * Nothing in the app hardcodes a colour; every surface reads from here so
 * themes (F-28) can swap the palette wholesale.
 *
 * One rule carries the system: `next` (yellow by default) only ever marks the
 * next episode and the control that logs it. Links, buttons and selection are ink.
 */

/** The Figma variables, per mode. */
const night = {
  ground: '#0E1C36',
  surface: '#182B4D',
  sunken: '#22395F',
  ink: '#EDF5FB',
  muted: '#A3B8D1',
  onAction: '#10233F',
  next: '#FFC91F',
  onNext: '#10233F',
  unwatched: '#3A5480',
  live: '#FF8A85',
} as const;

const day: Record<keyof typeof night, string> = {
  ground: '#D9E8F2',
  surface: '#F7FBFD',
  sunken: '#C3D8E6',
  ink: '#10233F',
  muted: '#425973',
  onAction: '#F7FBFD',
  next: '#FFC91F',
  onNext: '#10233F',
  unwatched: '#A9C3D5',
  live: '#A81E25',
};

/** OLED black keeps the navy steps for surfaces and drops the ground to black. */
const black: Record<keyof typeof night, string> = {
  ...night,
  ground: '#000000',
  surface: '#101B30',
  sunken: '#1B2C4A',
};

function buildPalette(tone: Record<keyof typeof night, string>) {
  return {
    background: tone.ground,
    surface: tone.ground,
    surfaceContainerLow: tone.surface,
    surfaceContainer: tone.surface,
    surfaceContainerHigh: tone.sunken,
    surfaceContainerHighest: tone.sunken,
    onSurface: tone.ink,
    onBackground: tone.ink,
    onSurfaceVariant: tone.muted,
    outline: tone.muted,
    outlineVariant: tone.sunken,
    /** Filled "do it" surface: primary buttons, selected chips, toasts. */
    primary: tone.ink,
    onPrimary: tone.onAction,
    primaryContainer: tone.ink,
    onPrimaryContainer: tone.onAction,
    secondaryContainer: tone.sunken,
    onSecondaryContainer: tone.ink,
    tertiaryContainer: tone.next,
    onTertiaryContainer: tone.onNext,
    /** The next episode, and only the next episode. */
    next: tone.next,
    onNext: tone.onNext,
    watched: tone.ink,
    unwatched: tone.unwatched,
    error: tone.live,
    errorContainer: tone.surface,
    onErrorContainer: tone.live,
  };
}

/** Night is the default theme. */
export const palette = buildPalette(night);
export const oledPalette = buildPalette(black);
export const dayPalette = buildPalette(day);

export type Palette = ReturnType<typeof buildPalette>;

/**
 * "Next episode colour" (F-28). Keys are stable ids persisted in user settings,
 * so they keep their old names; the labels are what people see.
 */
export const accents = {
  signal: { label: 'Yellow', next: '#FFC91F', onNext: '#10233F' },
  amber: { label: 'Tangerine', next: '#FF9F45', onNext: '#10233F' },
  cyan: { label: 'Cyan', next: '#4CD7F6', onNext: '#10233F' },
  matcha: { label: 'Matcha', next: '#A8E6A1', onNext: '#10233F' },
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
  sm: 8,
  DEFAULT: 10,
  /** Chips and toggles. */
  md: 12,
  /** Posters in rails and grids, icon buttons. */
  art: 14,
  /** Buttons, fields, banners. */
  lg: 16,
  /** Panels. */
  xl: 20,
  sheet: 28,
  full: 9999,
} as const;

/** Media aspect ratios, from the 110 x 156 poster in Figma. */
export const aspect = {
  cover: 110 / 156,
  banner: 16 / 9,
} as const;
