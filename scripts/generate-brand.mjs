import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import opentype from 'opentype.js';

const assets = new URL('../assets/', import.meta.url);
const require = createRequire(import.meta.url);
const colors = {
  ink: '#0e0d0b',
  cream: '#f1e9da',
  paperShadow: '#cfc0a7',
  vermilion: '#ff4a24',
  irisShadow: '#a82912',
};

// The angled lid, sliced shadow and oversized glint are drawn as manga inks.
const eye = 'M26 151C60 107 125 81 220 88C200 119 174 151 130 166C94 178 53 172 26 151Z';
const brow = 'M44 107C84 72 153 56 228 65L212 77C146 73 86 85 44 107Z';
const marks = [
  'M35 177L105 183L91 189L27 184Z',
  'M25 192L65 195L53 200L18 198Z',
];
const iris = '<ellipse cx="133" cy="119" rx="35" ry="45" transform="rotate(-15 133 119)"/>';
const pupil = 'M138 91L152 118L136 147L123 121Z';
const glint = 'M117 96L122 106L133 110L122 114L117 126L112 114L102 110L112 106Z';

function path(d, fill) {
  return `<path d="${d}" fill="${fill}"/>`;
}

function symbol(monochrome = false) {
  const { ink, cream, paperShadow, vermilion, irisShadow } = colors;
  const accents = [brow, ...marks].map((outline) => path(outline, monochrome ? '#fff' : vermilion)).join('\n');
  if (monochrome) {
    return `<defs>
  <mask id="iris-cutout" x="0" y="0" width="256" height="256" maskUnits="userSpaceOnUse">
    <rect width="256" height="256" fill="white"/>
    <g fill="black">${iris}</g>
    ${path(glint, 'white')}
  </mask>
</defs>
<path d="${eye}" fill="white" mask="url(#iris-cutout)"/>
${accents}`;
  }
  return `<defs><clipPath id="eyelid"><path d="${eye}"/></clipPath><clipPath id="iris">${iris}</clipPath></defs>
${path(eye, cream)}
<g clip-path="url(#eyelid)">
  ${path('M20 116C78 103 131 100 224 97L230 79H20Z', paperShadow)}
  <g fill="${vermilion}">${iris}</g>
  <g clip-path="url(#iris)">${path('M86 126C116 148 152 139 179 118V178H86Z', irisShadow)}</g>
  ${path(pupil, ink)}
  ${path(glint, cream)}
</g>
${accents}`;
}

const background = `<rect width="256" height="256" fill="${colors.ink}"/>
${path('M0 235L239 0H256V10L5 256H0Z', '#1c1713')}
${path('M0 218L221 0H224L0 222Z', '#291c16')}
${path('M168 256L256 170V173L172 256Z', '#36231b')}`;

function placeMark(content, scale) {
  return `<g transform="translate(128 128) scale(${scale}) translate(-123 -130)">
${content}
</g>`;
}

function svg(width, height, content, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<title>${title}</title>
${content}
</svg>
`;
}

function writePng(name, artwork, width) {
  const png = new Resvg(artwork, { fitTo: { mode: 'width', value: width } }).render().asPng();
  writeFileSync(new URL(name, assets), png);
}

const mark = symbol();
const adaptiveMark = placeMark(mark, 0.71);
const icon = svg(256, 256, `${background}\n${placeMark(mark, 0.98)}`, 'Cliffhanger app icon');
writeFileSync(new URL('brand-icon.svg', assets), icon);
writePng('icon.png', icon, 1024);
writePng('favicon.png', icon, 64);
writePng('android-icon-foreground.png', svg(256, 256, adaptiveMark, 'Cliffhanger adaptive foreground'), 1024);
writePng('android-icon-background.png', svg(256, 256, background, 'Cliffhanger adaptive background'), 1024);
writePng('android-icon-monochrome.png', svg(256, 256, placeMark(symbol(true), 0.71), 'Cliffhanger themed icon'), 1024);
writePng('splash-icon.png', svg(256, 256, adaptiveMark, 'Cliffhanger splash mark'), 1024);

const fontFile = readFileSync(require.resolve(
  '@expo-google-fonts/fraunces/600SemiBold_Italic/Fraunces_600SemiBold_Italic.ttf',
));
const font = opentype.parse(Uint8Array.from(fontFile).buffer);
const wordmark = font.getPath('Cliffhanger', 0, 0, 130);
const box = wordmark.getBoundingBox();
const wordmarkOutline = wordmark.toPathData({ decimalPlaces: 2, flipY: false, optimize: false });
const logo = svg(940, 232, `<g transform="translate(6 11) scale(0.82)">${placeMark(mark, 0.98)}</g>
<path d="${wordmarkOutline}" fill="${colors.cream}" transform="translate(${217 - box.x1} ${116 - (box.y1 + box.y2) / 2})"/>`, 'Cliffhanger logo');
writeFileSync(new URL('brand-logo.svg', assets), logo);
writePng('brand-logo.png', logo, 1410);
