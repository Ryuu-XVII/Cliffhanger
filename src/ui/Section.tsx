import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { spacing } from '@/theme/tokens';
import { SectionHeader } from './Header';

/** A titled block on a form or settings screen. */
export function Section({
  title,
  hint,
  gap = 10,
  first = false,
  children,
  style,
}: {
  title: string;
  hint?: string;
  gap?: number;
  /** The first block on a screen sits closer to the header. */
  first?: boolean;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[{ paddingHorizontal: spacing.gutter, paddingTop: first ? 8 : 28, gap }, style ?? {}]}>
      <SectionHeader title={title} hint={hint} inset={false} />
      {children}
    </View>
  );
}
