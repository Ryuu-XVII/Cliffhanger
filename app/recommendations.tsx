import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { resolveTitle } from '@/data/titles';
import { availabilityLabels, useDailyRecommendations, useRecommendationInbox } from '@/features/recommendations/dailyRecommendations';
import { pickReason } from '@/features/recommendations/pickReason';
import { Enter } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { BlockLoader } from '@/fx/BlockLoader';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { ScreenHeader } from '@/ui/Header';
import { Screen } from '@/ui/Screen';
import { EmptyState, ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';
import type { DailyPick } from '../supabase/functions/_shared/recommendations';

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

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
      <ScreenHeader title="Daily picks" showBack />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {picks.length ? (
          <View style={{ paddingHorizontal: spacing.gutter, gap: 18 }}>
            <Text variant="body" colour="onSurfaceVariant">
              {`${dateLabel}. ${COUNT_WORDS[picks.length] ?? picks.length} anime to start now or look forward to.`}
            </Text>
            <View style={{ gap: 20 }}>
              {picks.map((pick, index) => (
                <Enter key={pick.id} index={index} step={90} from={index % 2 ? 'right' : 'left'}>
                <PickRow
                  pick={pick}
                  onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(pick.id) } })}
                />
                </Enter>
              ))}
            </View>
          </View>
        ) : list.isPending ? (
          <BlockLoader label="Loading your anime picks" />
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
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const title = resolveTitle(pick.title, language);
  const premiere = pick.availability === 'upcoming' ? premiereLabel(pick.premiere) : null;
  const availability = premiere ? `Starts ${premiere}` : availabilityLabels[pick.availability];
  const reason = pickReason(pick, language);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${availability}. ${reason}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 16, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Cover uri={pick.cover} width={96} height={136} thumbnail />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="label" colour="onSurfaceVariant">{availability}</Text>
        <Text variant="section" numberOfLines={3}>{title}</Text>
        <Text variant="small" colour="onSurfaceVariant">{reason}</Text>
      </View>
    </Pressable>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
