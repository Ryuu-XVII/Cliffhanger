import { accents, dayPalette, oledPalette, palette } from '@/theme/tokens';

/**
 * WCAG contrast for the colour pairs the app actually renders.
 *
 * The palette claims AA contrast; this is what makes that claim checkable, for
 * every theme and every "next episode" colour somebody can pick.
 *
 * Thresholds are WCAG 2.1: 4.5:1 for normal text, 3:1 for large or bold text
 * and for non-text UI.
 */

const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

function relativeLuminance(hex: string): number {
  const value = hex.trim().replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('contrast helper', () => {
  it('matches the known extremes', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrast('#000000', '#000000')).toBeCloseTo(1, 5);
  });
});

describe.each([
  ['night', palette],
  ['day', dayPalette],
  ['black', oledPalette],
])('%s theme', (_name, theme) => {
  const surfaces = [theme.background, theme.surfaceContainerLow, theme.surfaceContainerHigh];

  it('reads body, quiet and warning text on every surface it can sit on', () => {
    for (const surface of surfaces) {
      expect(contrast(theme.onSurface, surface)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrast(theme.onSurfaceVariant, surface)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrast(theme.error, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('reads placeholder text, which is the faintest thing the app renders', () => {
    for (const surface of surfaces) {
      expect(contrast(theme.outline, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('reads filled buttons, selected chips and watched episode numbers', () => {
    expect(contrast(theme.onPrimary, theme.primary)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(theme.onPrimary, theme.watched)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('separates watched episodes from the ones still to come', () => {
    expect(contrast(theme.watched, theme.unwatched)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });
});

describe.each(Object.entries(accents))('%s next-episode colour', (_name, accent) => {
  it('reads the log button and the hanging episode number', () => {
    expect(contrast(accent.onNext, accent.next)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('stands out from the page in the dark themes', () => {
    expect(contrast(accent.next, palette.background)).toBeGreaterThanOrEqual(AA_NON_TEXT);
    expect(contrast(accent.next, oledPalette.background)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });
});
