import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { MotionReveal } from '@/motion/MotionReveal';
import { haptics } from '@/motion/haptics';
import { useReducedMotion } from '@/motion/useReducedMotion';
import { PressableScale } from '@/ui/PressableScale';

jest.mock('react-native-reanimated', () => {
  const linear = (value: number) => value;
  return {
    __esModule: true,
    default: {
      View: jest.requireActual('react-native').View,
      createAnimatedComponent: (component: unknown) => component,
    },
    Easing: { linear, quad: linear, out: () => linear, bezier: () => linear },
    useAnimatedStyle: (evaluate: () => unknown) => evaluate(),
    useSharedValue: (value: number) => ({ value }),
  };
});
jest.mock('@/motion/useReducedMotion', () => ({ useReducedMotion: jest.fn() }));
jest.mock('@/motion/haptics', () => ({ haptics: { press: jest.fn() } }));

describe('press feedback transforms', () => {
  it.each([false, true])('provides a valid idle transform with reduced motion %s', async (reduced) => {
    jest.mocked(useReducedMotion).mockReturnValue(reduced);
    const { getByTestId } = await render(<PressableScale testID="control" onPress={() => {}} />);

    expect(StyleSheet.flatten(getByTestId('control').props.style).transform).toEqual([]);
  });

  it('keeps the title detail reveal independent of its measured geometry', async () => {
    jest.mocked(useReducedMotion).mockReturnValue(false);
    const { getByTestId } = await render(<MotionReveal active={false} distance={0} testID="detail" />);
    expect(StyleSheet.flatten(getByTestId('detail').props.style).transform).toEqual([]);
  });

  it.each([true, false])('keeps native feedback silent on drag with haptics %s', async (haptic) => {
    jest.mocked(haptics.press).mockClear();
    const onPress = jest.fn();
    const { getByTestId } = await render(
      <PressableScale nativeFeedback haptic={haptic} testID="poster" onPress={onPress} />,
    );
    const poster = getByTestId('poster');

    await fireEvent(poster, 'pressIn');
    await fireEvent(poster, 'pressOut');
    expect(haptics.press).not.toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();

    await fireEvent.press(poster);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(haptics.press).toHaveBeenCalledTimes(haptic ? 1 : 0);
  });
});
