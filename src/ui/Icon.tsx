import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * The stroke glyphs drawn in the Figma redesign (tab bar, header, hero card).
 * Kept as raw paths so the app renders exactly what the mock shows, at the
 * same 24-unit grid and round caps, instead of an icon font's approximation.
 */
export type GlyphName =
  | 'home'
  | 'compass'
  | 'bookmark'
  | 'user'
  | 'plus'
  | 'bell'
  | 'arrowUpRight'
  | 'arrowLeft'
  | 'search'
  | 'settings';

const GLYPHS: Record<GlyphName, React.ReactNode> = {
  home: <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  compass: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="m16 8-2 6-6 2 2-6z" />
    </>
  ),
  bookmark: <Path d="M6 3h12v18l-6-4-6 4z" />,
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </>
  ),
  plus: <Path d="M12 5v14M5 12h14" />,
  bell: <Path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0" />,
  arrowUpRight: <Path d="M7 17 17 7M8 7h9v9" />,
  arrowLeft: <Path d="M19 12H5M11 18l-6-6 6-6" />,
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-3.5-3.5" />
    </>
  ),
  settings: (
    <>
      <Circle cx={12} cy={12} r={3} />
      <Path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
};

export function Glyph({
  name,
  size = 22,
  color,
  strokeWidth = 1.9,
}: {
  name: GlyphName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {GLYPHS[name]}
    </Svg>
  );
}
