import { useIsFocused } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Enter, useReducedMotion } from '@/motion';
import type { TypeToken } from '@/theme/typography';
import { Text } from '@/ui/Text';

/** Longer than this may not fit one line, and separate letters cannot ellipsise. */
const MAX_LETTERS = 16;

/** A screen title whose letters spring up one after another each time you arrive. */
export function KineticTitle({ children: title, variant }: { children: string; variant: TypeToken }) {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    if (focused) setVisit((count) => count + 1);
  }, [focused]);

  const letters = [...title];
  if (reduced || letters.length > MAX_LETTERS) {
    return <Text variant={variant} numberOfLines={1} accessibilityRole="header">{title}</Text>;
  }
  return (
    <View key={visit} accessible accessibilityRole="header" accessibilityLabel={title} style={{ flexDirection: 'row' }}>
      {letters.map((letter, index) => (
        <Enter key={index} from="letter" delay={index * 26}>
          <Text variant={variant}>{letter === ' ' ? '\u00A0' : letter}</Text>
        </Enter>
      ))}
    </View>
  );
}
