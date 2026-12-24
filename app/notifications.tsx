import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useDailyDate, useRecommendationInbox } from '@/features/recommendations/dailyRecommendations';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, spacing } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { ScreenHeader } from '@/ui/Header';
import { Screen } from '@/ui/Screen';
import { EmptyState, ErrorState } from '@/ui/States';
import { Text } from '@/ui/Text';

export default function NotificationInboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const today = useDailyDate();
  const { items, markRead, query } = useRecommendationInbox();
  const { isEnabled, refetch, isStale } = query;

  useFocusEffect(useCallback(() => {
    if (isEnabled && isStale) void refetch();
  }, [isEnabled, isStale, refetch]));

  return (
    <Screen>
      <ScreenHeader title="Notifications" showBack />
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.gutter, gap: spacing.md, paddingBottom: spacing.xl }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button label="Today’s picks" onPress={() => router.push('/recommendations')} />
          <Button label="Settings" variant="secondary" onPress={() => router.push('/settings/notifications')} />
        </View>
        {items.map((item) => {
          const dateLabel = item.kind === 'daily' && item.day === today ? 'Today'
            : new Date(item.kind === 'daily' ? item.day + 'T12:00:00' : item.time)
                .toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}. ${dateLabel}. ${item.body}`}
              onPress={() => {
                void markRead(item);
                if (item.kind === 'daily') router.push({ pathname: '/recommendations', params: { day: item.day } });
                else router.push({ pathname: '/title/[id]', params: { id: String(item.anilistId) } });
              }}
              style={({ pressed }) => ({
                padding: spacing.md, gap: spacing.xs, borderRadius: radii.lg, opacity: pressed ? 0.75 : 1,
                backgroundColor: item.read ? colors.surfaceContainerLow : colors.surfaceContainerHigh,
              })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                {!item.read ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary }} /> : null}
                <Text variant="labelSm" colour="onSurfaceVariant">
                  {dateLabel}
                </Text>
              </View>
              <Text variant="headlineSm">{item.title}</Text>
              <Text variant="bodyMd" colour="onSurfaceVariant">{item.body}</Text>
            </Pressable>
          );
        })}
        {query.isError ? <ErrorState error={query.error} onRetry={() => void refetch()} /> : null}
        {!items.length && !query.isError && !query.isLoading ? (
          <EmptyState icon="notifications-outline" title="You’re all caught up" message="Daily picks and episode alerts appear here." />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
