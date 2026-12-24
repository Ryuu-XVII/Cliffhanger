import React from 'react';
import { ScrollView, type ViewStyle } from 'react-native';

import { haptics } from '@/motion';
import { spacing } from '@/theme/tokens';
import { Chip } from './Chip';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Rendered as a trailing count, e.g. Watching 7. */
  badge?: number;
}

/** The horizontally scrolling status tabs at the top of the library. */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  style,
  accessibilityLabel = 'Filter list',
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      contentContainerStyle={{ paddingHorizontal: spacing.gutter, gap: 8 }}
      style={[{ flexGrow: 0, flexShrink: 0 }, style ?? {}]}
    >
      {options.map((option) => (
        <Chip
          key={option.value}
          label={option.label}
          count={option.badge}
          selected={option.value === value}
          haptic={false}
          accessibilityRole="tab"
          onPress={() => {
            if (option.value === value) return;
            haptics.press();
            onChange(option.value);
          }}
        />
      ))}
    </ScrollView>
  );
}
