import type { WithTimingConfig } from 'react-native-reanimated';

import { pressRelease, reveal, sheet } from './curves.generated';

function createTiming({ duration, samples }: {
  duration: number;
  samples: readonly number[];
}): WithTimingConfig {
  const intervals = samples.length - 1;
  return {
    duration,
    easing: (progress) => {
      'worklet';
      if (progress <= 0) return 0;
      if (progress >= 1) return 1;
      const position = progress * intervals;
      const index = Math.floor(position);
      const from = samples[index]!;
      const to = samples[index + 1]!;
      return from + (to - from) * (position - index);
    },
  };
}

export const motionTiming = {
  reveal: createTiming(reveal),
  pressRelease: createTiming(pressRelease),
  sheet: createTiming(sheet),
};
