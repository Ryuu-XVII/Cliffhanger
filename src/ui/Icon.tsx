import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * The stroke glyphs from the "Icon/*" components in Figma. Kept as raw paths so
 * the app renders exactly what the design shows, on the same 24-unit grid with
 * round caps, instead of an icon font's approximation.
 */
const GLYPHS = {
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
  minus: <Path d="M5 12h14" />,
  bell: <Path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0" />,
  back: <Path d="M19 12H5M11 18l-6-6 6-6" />,
  close: <Path d="m6 6 12 12M18 6 6 18" />,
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
  chevron: <Path d="m9 5 7 7-7 7" />,
  sliders: (
    <>
      <Path d="M4 8h9M19 8h1M4 16h1M11 16h9" />
      <Circle cx={16} cy={8} r={2.5} />
      <Circle cx={8} cy={16} r={2.5} />
    </>
  ),
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  more: <Path d="M5 12h.01M12 12h.01M19 12h.01" />,
  list: <Path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  swap: <Path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />,
  chart: <Path d="M5 20v-7M12 20V4M19 20v-11" />,
  share: <Path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6" />,
  edit: <Path d="M5 19h3L19 8l-3-3L5 16z" />,
  trash: <Path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />,
  eye: (
    <>
      <Path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <Circle cx={12} cy={12} r={2.5} />
    </>
  ),
  shield: <Path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />,
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  refresh: <Path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4" />,
  link: (
    <Path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />
  ),
  mail: <Path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  key: (
    <>
      <Circle cx={8} cy={15} r={4} />
      <Path d="m11 12 8-8M16 7l3 3" />
    </>
  ),
  file: <Path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
  cloud: <Path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.2A4.6 4.6 0 0 1 17 18z" />,
  star: <Path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.9-5.2 2.9 1-5.9L3.5 9.7l5.9-.8z" />,
} satisfies Record<string, React.ReactNode>;

export type GlyphName = keyof typeof GLYPHS;

export function Glyph({
  name,
  size = 22,
  color,
  strokeWidth = 2.2,
  filled = false,
}: {
  name: GlyphName;
  size?: number;
  color: string;
  strokeWidth?: number;
  filled?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {GLYPHS[name]}
    </Svg>
  );
}
