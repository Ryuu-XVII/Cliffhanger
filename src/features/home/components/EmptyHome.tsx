import { useIsFocused } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { HangingBlock } from '@/fx/HangingBlock';
import { Enter } from '@/motion';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

/** Home with nothing in Watching: an edge, a first episode, and the way to fill it. */
export function EmptyHome({ onFind }: { onFind: () => void }) {
  const { colors } = useTheme();
  const focused = useIsFocused();
  return (
    <View>
      <View style={{ height: 200 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Enter from="left" style={{ position: 'absolute', left: 0, top: 30, width: 130, height: 24, backgroundColor: colors.watched }} />
        <HangingBlock size={90} radius={16} active={focused} delay={250} style={{ position: 'absolute', left: 150, top: 30 }}>
          <Text variant="display" colour={colors.onNext}>1</Text>
        </HangingBlock>
      </View>
      <View style={{ paddingHorizontal: spacing.gutter, gap: 8 }}>
        <Text variant="displayMd">Nothing on the go</Text>
        <Text variant="body" colour="onSurfaceVariant">
          Find a show and add it to Watching. Its next episode will hang here, one tap from logged.
        </Text>
        <Button label="Find something to watch" onPress={onFind} fullWidth style={{ marginTop: 10 }} />
      </View>
    </View>
  );
}
