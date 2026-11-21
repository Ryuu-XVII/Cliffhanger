import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { MotionReveal } from '@/motion/MotionReveal';
import { stripHtml } from '@/data/transforms';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui/Text';

/**
 * F-02 synopsis with a read-more affordance. AniList descriptions carry stray
 * markup even with asHtml:false, so everything runs through stripHtml first.
 */
export function Synopsis({ description }: { description: string | null | undefined }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const text = stripHtml(description);
  if (!text) return null;

  return (
    <View
      style={{
        marginHorizontal: spacing.gutter,
        padding: spacing.md,
        borderRadius: radii.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.surfaceContainerHighest,
      }}
    >
      <Text variant="headlineSm">Synopsis</Text>

      <MotionReveal active={expanded} distance={0} style={{ marginTop: spacing.sm }}>
        <Text variant="bodyMd" colour="onSurfaceVariant" numberOfLines={expanded ? undefined : 4}>
          {text}
        </Text>
      </MotionReveal>

      <Pressable
        onPress={() => setExpanded((value) => !value)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Show less' : 'Read more'}
        accessibilityState={{ expanded }}
        style={{ flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm }}
      >
        <Text variant="mono" colour={colors.primary} uppercase>
          {expanded ? 'Show less' : 'Read more'}
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={colors.primary}
          style={{ marginLeft: 4 }}
        />
      </Pressable>
    </View>
  );
}
