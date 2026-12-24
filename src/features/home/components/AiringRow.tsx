import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { AiringScheduleItem } from '@/api/anilist';
import { resolveTitle } from '@/data/titles';
import { useSettingsStore } from '@/stores/settingsStore';
import { countdownPillLabel, formatClock } from '@/utils/time';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

/**
 * F-14 - one line of the "Airing tonight" schedule: broadcast time, art, the
 * episode against where you are, and a countdown pill. The next episode to air
 * is lit in the signal colour; the rest stay quiet. The parent passes `now`,
 * ticking once a minute - §9 forbids a continuously running animation on Home.
 */
export function AiringRow({
  item,
  progress,
  isNext,
  isLast,
  now,
}: {
  item: AiringScheduleItem;
  /** Units the user has logged for this title, when tracked. */
  progress?: number;
  isNext: boolean;
  isLast: boolean;
  now: Date;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);

  const media = item.media;
  if (!media) return null;

  const title = resolveTitle(media.title, language);
  const pill = countdownPillLabel(item.airingAt, now);
  const clock = formatClock(item.airingAt);
  const meta =
    progress !== undefined
      ? `Ep ${item.episode} · you're on ${progress}`
      : `Ep ${item.episode}`;

  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(media.id) } })}
      nativeFeedback
      haptic={false}
      radiusFrom={0}
      accessibilityLabel={`${title}, episode ${item.episode}, airs at ${clock}, ${pill}`}
      style={[
        styles.row,
        isLast ? {} : { borderBottomWidth: 1, borderBottomColor: colors.surfaceContainerHighest },
      ]}
    >
      <Text variant="monoLg" colour={isNext ? colors.primary : colors.onSurfaceVariant}>
        {clock}
      </Text>

      <Cover uri={media.coverImage?.large ?? media.coverImage?.medium ?? null} width={46} height={64} radius={12} />

      <View style={styles.meta}>
        <Text variant="titleMd" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="bodySm" colour="onSurfaceVariant" numberOfLines={1}>
          {meta}
        </Text>
      </View>

      <View
        style={[
          styles.pill,
          { backgroundColor: isNext ? colors.primary : colors.surfaceContainerHigh },
        ]}
      >
        <Text
          variant="mono"
          uppercase
          colour={isNext ? colors.onPrimary : colors.onSurfaceVariant}
          style={{ letterSpacing: 0.44 }}
        >
          {pill}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  meta: { flex: 1, gap: 3 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
});
