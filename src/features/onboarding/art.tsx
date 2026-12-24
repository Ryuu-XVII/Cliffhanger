import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { HangingBlock } from '@/fx/HangingBlock';
import { FoilCard } from '@/fx/tilt';
import { Enter } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';

export interface ArtProps {
  width: number;
  /** Only the page on screen plays. */
  active: boolean;
}

/**
 * Illustrations for the three intro pages, drawn from the app's own parts. The
 * posters are flat blocks except on the last page: the intro has to work on a
 * first launch with no connection.
 */
const BLOCK: ViewStyle = {
  position: 'absolute',
  width: 84,
  height: 84,
  borderRadius: 16,
  alignItems: 'center',
  justifyContent: 'center',
};

/** Two watched, the third hanging, the fourth below. */
export function LedgeArt({ width, active }: ArtProps) {
  const { colors } = useTheme();
  const scale = width / 390;
  // Rebuilt each time the page comes round, so the scene plays again.
  if (!active) return null;
  return (
    <View style={{ width: 390, height: 300, transformOrigin: 'top left', transform: [{ scale }] }}>
      <Enter from="drop" delay={80} style={[BLOCK, { left: 20, top: 110, backgroundColor: colors.watched }]}>
        <Text variant="display" colour={colors.onPrimary}>1</Text>
      </Enter>
      <Enter from="drop" delay={240} style={[BLOCK, { left: 112, top: 110, backgroundColor: colors.watched }]}>
        <Text variant="display" colour={colors.onPrimary}>2</Text>
      </Enter>
      <HangingBlock size={84} radius={16} delay={420} style={{ position: 'absolute', left: 226, top: 122 }}>
        <Text variant="display" colour={colors.onNext}>3</Text>
      </HangingBlock>
      <Enter from="below" delay={700} style={[BLOCK, { left: 306, top: 206, backgroundColor: colors.surfaceContainerHigh }]}>
        <Text variant="display" colour="onSurfaceVariant">4</Text>
      </Enter>
    </View>
  );
}

/** Episodes per day in the sample week. */
const WEEK = [2, 1, 2, 1, 0, 1, 1];

export function WeekArt({ width, active }: ArtProps) {
  const { colors } = useTheme();
  const today = new Date();
  if (!active) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4, width, paddingHorizontal: spacing.gutter, paddingTop: 50 }}>
      {WEEK.map((count, offset) => {
        const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
        return (
          <View
            key={offset}
            style={{
              flex: 1,
              alignItems: 'center',
              alignSelf: 'flex-start',
              gap: 6,
              paddingTop: 8,
              paddingBottom: 5,
              borderRadius: radii.art,
              backgroundColor: offset === 0 ? colors.surfaceContainerLow : 'transparent',
            }}
          >
            <View style={{ alignItems: 'center' }}>
              <Text variant="tab" colour={offset === 0 ? 'onSurface' : 'onSurfaceVariant'}>
                {date.toLocaleDateString('en-GB', { weekday: 'short' })}
              </Text>
              <Text variant="row">{date.getDate()}</Text>
            </View>
            {Array.from({ length: count }, (_, index) => (
              <Enter
                key={index}
                from="drop"
                delay={120 + offset * 70 + index * 130}
                style={{
                  width: 38,
                  height: 54,
                  borderRadius: radii.sm,
                  backgroundColor: offset === 0 && index === 0 ? colors.next : colors.unwatched,
                }}
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

/** Frieren on AniList, matching the example titles under it. */
const SAMPLE_COVER =
  'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg';

export function TitleArt({ width, active }: ArtProps) {
  if (!active) return null;
  return (
    <View style={{ width, alignItems: 'center', paddingTop: 36 }}>
      <Enter from="flip" delay={80}>
        <FoilCard width={170} height={240} radius={20}>
          <Cover uri={SAMPLE_COVER} width={170} height={240} radius={20} />
        </FoilCard>
      </Enter>
    </View>
  );
}
