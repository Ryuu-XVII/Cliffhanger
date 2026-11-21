import { accents, oledPalette, palette } from '@/theme/tokens';

/**
 * WCAG contrast for the colour pairs the app actually renders.
 *
 * The palette claims AA contrast; this is what makes that claim checkable. It
 * also caught a real defect: the accents overrode `primaryContainer` but not
 * `onPrimaryContainer`, so picking Sunset painted a chip orange and wrote its
 * label in the amethyst theme's dark purple.
 *
 * Thresholds are WCAG 2.1: 4.5:1 for normal text, 3:1 for large or bold text
 * and for non-text UI such as borders and status dots.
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
  ['obsidian', palette],
  ['oled', oledPalette],
])('%s theme', (_name, theme) => {
  const surfaces = [
    theme.background,
    theme.surfaceContainerLow,
    theme.surfaceContainerHigh,
  ];

  it('reads body text on every surface it can sit on', () => {
    for (const surface of surfaces) {
      expect(contrast(theme.onSurface, surface)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrast(theme.onSurfaceVariant, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('reads placeholder text, which is the faintest thing the app renders', () => {
    for (const surface of surfaces) {
      expect(contrast(theme.outline, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('keeps status colours distinguishable as non-text marks', () => {
    for (const surface of surfaces) {
      for (const status of [theme.watchingGreen, theme.planningBlue, theme.onHoldYellow]) {
        expect(contrast(status, surface)).toBeGreaterThanOrEqual(AA_NON_TEXT);
      }
    }
  });
});

describe.each(Object.entries(accents))('%s accent', (_name, accent) => {
  it('reads as accent text on the page', () => {
    expect(contrast(accent.primary, palette.background)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(accent.primary, oledPalette.background)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('reads a filled button label', () => {
    expect(contrast(accent.onPrimary, accent.primary)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  /*
   * The one that was broken. A selected chip paints itself `primaryContainer`
   * and writes on it with `onPrimaryContainer`; when accents did not override
   * the latter it came from whichever theme happened to define it.
   */
  it('reads a selected chip label in its own hue', () => {
    expect(contrast(accent.onPrimaryContainer, accent.primaryContainer)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });
});

describe('badges that sit on a container colour', () => {
  it('reads the airing day badge in both of its states', () => {
    expect(contrast(palette.onTertiaryContainer, palette.tertiaryContainer)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
    expect(
      contrast(palette.onSecondaryContainer, palette.secondaryContainer),
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('reads a negated search filter pill', () => {
    expect(contrast(palette.onErrorContainer, palette.errorContainer)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });
});
