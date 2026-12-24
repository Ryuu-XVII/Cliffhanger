import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import opentype from 'opentype.js';

/**
 * The Cliffhanger mark: a cliff, and the next episode tipping off its edge. It
 * is the app's own episode ledge, so the colours match the Night theme in
 * src/theme/tokens.ts. The pupil and glint carry over from the original eye.
 */
const assets = new URL('../assets/', import.meta.url);
const require = createRequire(import.meta.url);
const colors = {
  ground: '#0E1C36',
  ice: '#EDF5FB',
  next: '#FFC91F',
  onNext: '#10233F',
};

const SIZE = 256;
const BLOCK = 84;
/** Where the block's top-left corner pivots, and how far it has tipped. */
const PIVOT = { x: 111, y: 84 };
const TILT = 14;
const CLIFF = { edge: 86, top: 90 };

/** Drawn in the block's own 84-unit square, before it tips. */
const pupil = 'M49 13L66 43L49 73L32 43Z';
const glint = 'M22 14L25 23L34 26L25 29L22 38L19 29L10 26L19 23Z';

function path(d, fill) {
  return `<path d="${d}" fill="${fill}"/>`;
}

function block(monochrome = false) {
  const square = `<rect width="${BLOCK}" height="${BLOCK}" rx="17" fill="${monochrome ? '#fff' : colors.next}"`;
  const face = monochrome
    ? `<defs><mask id="pupil" maskUnits="userSpaceOnUse" x="0" y="0" width="${BLOCK}" height="${BLOCK}">
  <rect width="${BLOCK}" height="${BLOCK}" fill="#fff"/>${path(pupil, '#000')}${path(glint, '#fff')}
</mask></defs>
${square} mask="url(#pupil)"/>`
    : `${square}/>
${path(pupil, colors.onNext)}
${path(glint, colors.ice)}`;
  return `<g transform="translate(${PIVOT.x} ${PIVOT.y}) rotate(${TILT})">
${face}
</g>`;
}

/** Runs off the left and bottom of the canvas, for icons that fill their frame. */
function bleedingCliff(fill = colors.ice) {
  const { edge, top } = CLIFF;
  return path(`M-64 ${top}H${edge - 12}A12 12 0 0 1 ${edge} ${top + 12}V320H-64Z`, fill);
}

/**
 * Two episodes side by side, for the splash and the logo: one on solid ground,
 * one tipping. Centred on the canvas, inside Android's circular splash mask.
 */
function pair(scale, monochrome = false) {
  return `<g transform="translate(128 128) scale(${scale}) translate(-112 -135)">
<rect x="4" y="${PIVOT.y}" width="${BLOCK}" height="${BLOCK}" rx="17" fill="${monochrome ? '#fff' : colors.ice}"/>
${block(monochrome)}
</g>`;
}

const ground = `<rect width="${SIZE}" height="${SIZE}" fill="${colors.ground}"/>`;

/** Scales about the centre of the canvas. */
function zoom(content, scale) {
  return `<g transform="translate(128 128) scale(${scale}) translate(-136 -134)">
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

const icon = svg(SIZE, SIZE, `${ground}\n${zoom(`${bleedingCliff()}\n${block()}`, 1.42)}`, 'Cliffhanger app icon');
writeFileSync(new URL('brand-icon.svg', assets), icon);
writePng('icon.png', icon, 1024);
writePng('favicon.png', icon, 64);
// The full-size master, kept beside the project for store listings.
writePng('../APP ICON/ICON.png', icon, 1024);

// Android layers: the cliff stays with the background, so the launcher's own
// parallax moves the hanging block against it.
const ADAPTIVE = 1;
writePng('android-icon-foreground.png', svg(SIZE, SIZE, zoom(block(), ADAPTIVE), 'Cliffhanger adaptive foreground'), 1024);
writePng('android-icon-background.png', svg(SIZE, SIZE, `${ground}\n${zoom(bleedingCliff(), ADAPTIVE)}`, 'Cliffhanger adaptive background'), 1024);
writePng('android-icon-monochrome.png', svg(SIZE, SIZE, zoom(`${bleedingCliff('#fff')}\n${block(true)}`, ADAPTIVE), 'Cliffhanger themed icon'), 1024);

// Status bar icons are drawn from alpha alone, so this one is white on clear.
writePng('notification-icon.png', svg(SIZE, SIZE, pair(1.12, true), 'Cliffhanger notification icon'), 96);
writePng('splash-icon.png', svg(SIZE, SIZE, pair(0.8), 'Cliffhanger splash mark'), 1024);

const fontFile = readFileSync(require.resolve(
  '@expo-google-fonts/dela-gothic-one/400Regular/DelaGothicOne_400Regular.ttf',
));
const font = opentype.parse(Uint8Array.from(fontFile).buffer);
const FONT_SIZE = 104;
// Set glyph by glyph: this face trips opentype.js when a whole run is laid out.
let pen = 0;
const glyphs = [...'Cliffhanger'].map((letter) => {
  const glyph = font.charToGlyph(letter);
  const outline = glyph.getPath(pen, 0, FONT_SIZE);
  pen += (glyph.advanceWidth / font.unitsPerEm) * FONT_SIZE;
  return outline;
});
const boxes = glyphs.map((outline) => outline.getBoundingBox());
const box = {
  x1: Math.min(...boxes.map((item) => item.x1)),
  x2: Math.max(...boxes.map((item) => item.x2)),
  y1: Math.min(...boxes.map((item) => item.y1)),
  y2: Math.max(...boxes.map((item) => item.y2)),
};
const wordmarkOutline = glyphs
  .map((outline) => outline.toPathData({ decimalPlaces: 2, flipY: false, optimize: false }))
  .join('');
const LOGO_TEXT_X = 236;
const logoWidth = Math.ceil(LOGO_TEXT_X + (box.x2 - box.x1) + 16);
const logo = svg(logoWidth, 232, `<g transform="translate(-6 -12)">${pair(0.94)}</g>
<path d="${wordmarkOutline}" fill="${colors.ice}" transform="translate(${LOGO_TEXT_X - box.x1} ${116 - (box.y1 + box.y2) / 2})"/>`, 'Cliffhanger logo');
writeFileSync(new URL('brand-logo.svg', assets), logo);
writePng('brand-logo.png', logo, 1410);
