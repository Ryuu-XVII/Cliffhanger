import { writeFileSync } from 'node:fs';
import { spring } from 'motion';

const profiles = {
  reveal: { duration: 250, bounce: 0 },
  pressRelease: { duration: 220, bounce: 0.18 },
  sheet: { duration: 350, bounce: 0.06 },
};

// Sample more densely than a frame at 120 Hz. Native worklets interpolate
// between samples using the display clock.
const output = Object.entries(profiles).map(([name, options]) => {
  const generator = spring({ ...options, keyframes: [0, 1] });
  const intervals = Math.ceil(options.duration / 6);
  const samples = Array.from({ length: intervals + 1 }, (_, index) =>
    Number(generator.next((index / intervals) * options.duration).value.toFixed(5)),
  );
  samples[0] = 0;
  samples[intervals] = 1;
  const rows = [];
  for (let index = 0; index < samples.length; index += 10) {
    rows.push('    ' + samples.slice(index, index + 10).join(', ') + ',');
  }
  return `export const ${name} = {\n  duration: ${options.duration},\n  samples: [\n${rows.join('\n')}\n  ],\n} as const;`;
}).join('\n\n');

writeFileSync(
  new URL('../src/motion/curves.generated.ts', import.meta.url),
  '// Generated from Motion springs by npm run motion:generate.\n\n' + output + '\n',
);
