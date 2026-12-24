import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';
import type { TypeToken } from '@/theme/typography';
import { Text } from '@/ui/Text';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ROLL = { damping: 18, stiffness: 95, mass: 0.9 };

/**
 * A number whose digits roll like a departure board. Takes the text as shown,
 * so commas, decimals and percent signs stay put while the digits turn.
 */
export function RollingNumber({
  value,
  variant,
  colour = 'onSurface',
  delay = 0,
}: {
  value: string | number;
  variant: TypeToken;
  colour?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  const text = String(value);
  if (reduced) return <Text variant={variant} colour={colour} numberOfLines={1}>{text}</Text>;

  const characters = [...text];
  return (
    <View accessible accessibilityLabel={text} style={{ flexDirection: 'row' }}>
      {characters.map((character, index) => {
        // Keyed from the right, so 99 to 100 turns the units in place.
        const place = characters.length - index;
        return /\d/.test(character) ? (
          <Digit
            key={place}
            digit={Number(character)}
            variant={variant}
            colour={colour}
            delay={delay + index * 70}
          />
        ) : (
          <Text key={`${place}${character}`} variant={variant} colour={colour}>{character}</Text>
        );
      })}
    </View>
  );
}

function Digit({ digit, variant, colour, delay }: {
  digit: number;
  variant: TypeToken;
  colour: string;
  delay: number;
}) {
  const { type } = useTheme();
  const line = type[variant].lineHeight ?? 24;
  const position = useSharedValue(0);

  useEffect(() => {
    position.value = withDelay(delay, withSpring(digit, ROLL));
    // The delay only staggers the roll; it is not a reason to start another.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digit, position]);

  const strip = useAnimatedStyle(() => ({ transform: [{ translateY: -position.value * line }] }));

  return (
    <View style={{ height: line, overflow: 'hidden' }}>
      {/* Holds the width of the digit that will be showing. */}
      <Text variant={variant} style={{ opacity: 0 }}>{digit}</Text>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, strip]}>
        {DIGITS.map((item) => (
          <Text key={item} variant={variant} colour={colour} align="center" numberOfLines={1}>{item}</Text>
        ))}
      </Animated.View>
    </View>
  );
}
