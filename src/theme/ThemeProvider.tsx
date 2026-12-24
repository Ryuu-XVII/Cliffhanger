import React, { createContext, useContext, useMemo } from 'react';
import { useWindowDimensions, type TextStyle } from 'react-native';

import type { ThemeId } from '@/data/models';
import { useSettingsStore } from '@/stores/settingsStore';
import { accents, dayPalette, oledPalette, palette, type Palette } from './tokens';
import { scaleType, type TypeToken, type as typeScale } from './typography';

export interface Theme {
  colors: Palette;
  /** Typography already scaled for the current OS font scale. */
  type: Record<TypeToken, TextStyle>;
  isDay: boolean;
}

/** 'obsidian' is the stored id for Night; renaming it would orphan synced settings. */
const PALETTES: Record<ThemeId, Palette> = {
  obsidian: palette,
  day: dayPalette,
  oled: oledPalette,
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const themeId = useSettingsStore((s) => s.settings.theme);
  const accentId = useSettingsStore((s) => s.settings.accent);
  const { fontScale } = useWindowDimensions();

  const value = useMemo<Theme>(() => {
    // Installs from before a redesign may still hold a retired theme or accent.
    const base = PALETTES[themeId] ?? palette;
    const { next, onNext } = accents[accentId] ?? accents.signal;
    const type = Object.fromEntries(
      Object.entries(typeScale).map(([key, style]) => [key, scaleType(style, fontScale)]),
    ) as Record<TypeToken, TextStyle>;

    return { colors: { ...base, next, onNext }, type, isDay: themeId === 'day' };
  }, [themeId, accentId, fontScale]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
