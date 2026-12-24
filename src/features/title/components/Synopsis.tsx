import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { stripHtml } from '@/data/transforms';
import { spacing } from '@/theme/tokens';
import { SectionHeader } from '@/ui/Header';
import { Text } from '@/ui/Text';

/** Longer than this will not fit the four collapsed lines. */
const FITS_COLLAPSED = 170;

/**
 * F-02 synopsis with a read-more affordance. AniList descriptions carry stray
 * markup even with asHtml:false, so everything runs through stripHtml first.
 */
export function Synopsis({ description }: { description: string | null | undefined }) {
  const [expanded, setExpanded] = useState(false);
  const text = stripHtml(description);
  if (!text) return null;

  return (
    <View style={{ paddingHorizontal: spacing.gutter, gap: 8 }}>
      <SectionHeader title="Story" inset={false} />
      <Text variant="body" numberOfLines={expanded ? undefined : 4}>{text}</Text>
      {text.length > FITS_COLLAPSED ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={{ alignSelf: 'flex-start' }}
        >
          <Text variant="label">{expanded ? 'Show less' : 'Read more'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
