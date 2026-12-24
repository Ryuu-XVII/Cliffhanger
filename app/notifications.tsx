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
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: spacing.gutter }}>
          <Button label="Today’s picks" onPress={() => router.push('/recommendations')} style={{ flex: 1 }} />
          <Button
            label="Settings"
            variant="secondary"
            onPress={() => router.push('/settings/notifications')}
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 24, gap: 10 }}>
          {items.map((item) => {
            const date = new Date(item.kind === 'daily' ? `${item.day}T12:00:00` : item.time);
            const isToday = item.kind === 'daily'
              ? item.day === today
              : date.toDateString() === new Date().toDateString();
            const dateLabel = isToday
              ? 'Today'
              : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
                  gap: 3,
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                  borderRadius: radii.lg,
                  opacity: pressed ? 0.75 : 1,
                  // Unread alerts sit on a panel; read ones settle into the page.
                  backgroundColor: item.read ? 'transparent' : colors.surfaceContainerLow,
                })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text variant="row" numberOfLines={2} style={{ flex: 1 }}>{item.title}</Text>
                  <Text variant="small" colour="onSurfaceVariant">{dateLabel}</Text>
                </View>
                <Text variant="small" colour="onSurfaceVariant">{item.body}</Text>
              </Pressable>
            );
          })}
        </View>
        {query.isError ? <ErrorState error={query.error} onRetry={() => void refetch()} compact /> : null}
        {!items.length && !query.isError && !query.isLoading ? (
          <EmptyState title="You’re all caught up" message="Episode alerts and daily picks appear here." compact />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
