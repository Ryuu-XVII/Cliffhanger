import React from 'react';
import { View } from 'react-native';

import { IconButton } from './Button';
import { Text } from './Text';

/** Steps through an ordered sequence with the current item named in between. */
export function Stepper({
  label,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
}: {
  label: string;
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <IconButton icon="back" accessibilityLabel={previousLabel} onPress={onPrevious} />
      <Text variant="section" align="center" style={{ flex: 1 }} accessibilityLiveRegion="polite">
        {label}
      </Text>
      <IconButton icon="chevron" accessibilityLabel={nextLabel} onPress={onNext} />
    </View>
  );
}
