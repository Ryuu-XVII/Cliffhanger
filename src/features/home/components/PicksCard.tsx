import { useIsFocused, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Enter } from '@/motion';
import { useDailyRecommendations } from '@/features/recommendations/dailyRecommendations';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';

/** Position of each fanned cover, from the Figma card. The middle one sits on top. */
const FAN = [
  { left: 0, top: 10 },
  { left: 30, top: 4 },
  { left: 60, top: 10 },
];
const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

export function picksTitle(count: number): string {
  return `${COUNT_WORDS[count] ?? count} ${count === 1 ? 'pick' : 'picks'} for you`;
}

/** The way into today's recommendations from the bottom of Home. */
export function PicksCard() {
  const router = useRouter();
  const { colors } = useTheme();
  const { query } = useDailyRecommendations(undefined, useIsFocused());
  const picks = query.data?.picks ?? [];
  if (picks.length === 0) return null;
  const personal = picks.some((pick) => pick.reason.kind !== 'trending');

  return (
    <Pressable
      onPress={() => router.push('/recommendations')}
      accessibilityRole="button"
      accessibilityLabel={`${picksTitle(picks.length)}. Opens today’s picks`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surfaceContainerHigh, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.text}>
        <Text variant="section">{picksTitle(picks.length)}</Text>
        <Text variant="small" colour="onSurfaceVariant">
          {personal ? 'Chosen today from what you finished and rated.' : 'Popular shows to start with. New ones every day.'}
        </Text>
      </View>
      <View style={styles.fan}>
        {picks.slice(0, FAN.length).map((pick, index) => (
          <Enter
            key={pick.id}
            from="pop"
            index={index}
            step={130}
            delay={350}
            style={[styles.cover, FAN[index], { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <Cover uri={pick.cover} width={56} height={80} radius={8} thumbnail />
          </Enter>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 36,
    marginHorizontal: spacing.gutter,
    paddingHorizontal: 18,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  text: { flex: 1, gap: 4, paddingVertical: 20 },
  fan: { width: 116, height: 96 },
  cover: { position: 'absolute', margin: -3, padding: 3, borderRadius: 11 },
});
