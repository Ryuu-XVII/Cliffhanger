import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { resolveTitle } from '@/data/titles';
import { availabilityLabels, useDailyRecommendations, useRecommendationInbox } from '@/features/recommendations/dailyRecommendations';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { ScreenHeader } from '@/ui/Header';
import { Glyph } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { EmptyState, ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import type { DailyPick } from '../supabase/functions/_shared/recommendations';

function premiereLabel(premiere: DailyPick['premiere']): string | null {
  const year = premiere?.year;
  if (!year) return null;
  if (!premiere.month) return String(year);
  const date = new Date(year, premiere.month - 1, premiere.day ?? 1);
  return date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', ...(premiere.day ? { day: 'numeric' } : {}),
  });
}

export default function RecommendationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { day: requested } = useLocalSearchParams<{ day?: string }>();
  const { day, today, query: list } = useDailyRecommendations(requested);
  const { items, markRead } = useRecommendationInbox();
  const notification = items.find((item) => item.id === 'daily:' + day);

  useEffect(() => {
    if (list.data && notification && !notification.read) void markRead(notification);
  }, [list.data, markRead, notification]);

  const dateLabel = new Date(day + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  });
  const picks = list.data?.picks ?? [];

  return (
    <Screen>
      <ScreenHeader title="Daily picks" overline={dateLabel} showBack />
      <ScrollView contentContainerStyle={{ gap: spacing.md, paddingHorizontal: spacing.gutter, paddingBottom: spacing.xl }}>
        {picks.length ? (
          <>
            <Text variant="bodyMd" colour="onSurfaceVariant">
              Anime to start now, upcoming premieres, and picks based on your library.
            </Text>
            {picks.map((pick) => <PickRow key={pick.id} pick={pick} onPress={() => {
              router.push({ pathname: '/title/[id]', params: { id: String(pick.id) } });
            }} />)}
          </>
        ) : list.isPending ? (
          <ActivityIndicator color={colors.primary} accessibilityLabel="Loading your anime picks" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <EmptyState
            title="No picks for this date"
            message={day === today ? 'Check back when the catalogue is available.' : 'Open today’s list for more anime to explore.'}
            actionLabel={day === today ? 'Try again' : 'Today’s picks'}
            onAction={day === today ? () => void list.refetch() : () => router.replace('/recommendations')}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

function PickRow({ pick, onPress }: { pick: DailyPick; onPress: () => void }) {
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const title = resolveTitle(pick.title, language);
  const premiere = pick.availability === 'upcoming' ? premiereLabel(pick.premiere) : null;
  const reason = pick.reason;
  const explanation = reason.kind === 'planned' ? 'On your Watch Later list'
    : reason.kind === 'sequel' ? 'Continues ' + resolveTitle(reason.title, language)
    : reason.kind === 'similar' ? 'Similar to ' + resolveTitle(reason.title, language)
    : reason.kind === 'genre' ? 'Matches your interest in ' + reason.genre
    : reason.kind === 'theme' ? 'Shares a theme you like · ' + reason.theme
    : 'Popular with anime fans';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${availabilityLabels[pick.availability]}. ${explanation}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.sm,
        borderRadius: radii.lg, backgroundColor: colors.surfaceContainerLow, opacity: pressed ? 0.75 : 1,
      })}
    >
      <Cover uri={pick.cover} width={72} height={102} thumbnail />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="labelSm" colour={colors.primary}>{availabilityLabels[pick.availability]}{premiere ? ' · ' + premiere : ''}</Text>
        <Text variant="headlineSm" numberOfLines={2}>{title}</Text>
        <Text variant="labelSm" colour="onSurfaceVariant">{explanation}</Text>
      </View>
      <Glyph name="arrowUpRight" size={18} color={colors.onSurfaceVariant} />
    </Pressable>
  );
}
