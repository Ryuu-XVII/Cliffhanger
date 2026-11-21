import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';

import { supabaseConfigured } from '@/data/supabase';
import { computeStats } from '@/features/stats/compute';
import { displayName, useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { relativeTime } from '@/utils/time';
import { Button } from '@/ui/Button';
import { ScreenHeader } from '@/ui/Header';
import { Row } from '@/ui/Row';
import { Screen, useTabBarClearance } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/**
 * Profile is the hub for everything that is not a title: identity, the stats
 * summary, linked services, and the doors to settings and data management.
 */
export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const clearance = useTabBarClearance();

  const isAnonymous = useAuthStore((state) => state.isAnonymous);
  const linked = useAuthStore((state) => state.linked);
  const name = useAuthStore(displayName);

  const entries = useLibraryStore((state) => state.entries);
  const lastSyncedAt = useLibraryStore((state) => state.lastSyncedAt);
  const pending = useLibraryStore((state) => state.pending);

  const stats = useMemo(() => computeStats(Object.values(entries)), [entries]);

  function syncStatusLabel(): string {
    if (isAnonymous) {
      return supabaseConfigured
        ? 'Local library, not synced'
        : 'Local library. Add Supabase config to sync.';
    }
    if (lastSyncedAt) return `Synced ${relativeTime(lastSyncedAt)}`;
    return 'Not synced yet';
  }

  return (
    <Screen motion="tab">
      <ScreenHeader overline="Your corner" title="You" />

      <ScrollView contentContainerStyle={{ paddingBottom: clearance }} showsVerticalScrollIndicator={false}>
        <View
          style={{
            marginHorizontal: spacing.gutter,
            padding: spacing.lg,
            borderRadius: radii.lg,
            backgroundColor: colors.surfaceContainerLow,
            borderWidth: 1,
            borderColor: colors.surfaceContainerHighest,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surfaceContainerHighest,
              }}
            >
              <Text variant="headlineMd" colour={colors.primary}>
                {name.slice(0, 1).toUpperCase()}
              </Text>
            </View>

            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text variant="headlineSm" numberOfLines={1}>
                {name}
              </Text>
              <Text variant="labelSm" colour="onSurfaceVariant">
                {syncStatusLabel()}
              </Text>
            </View>
          </View>

          {isAnonymous ? (
            <Button
              label="Sign in or create account"
              onPress={() => router.push('/auth')}
              fullWidth
              style={{ marginTop: spacing.md }}
            />
          ) : null}

          {pending > 0 ? (
            <Text variant="labelSm" colour={colors.onHoldYellow} style={{ marginTop: spacing.sm }}>
              {`${pending} ${pending === 1 ? 'change' : 'changes'} waiting to sync`}
            </Text>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.gutter, marginTop: spacing.md }}>
          <StatTile label="Titles" value={String(stats.totalEntries)} />
          <StatTile label="Episodes" value={String(stats.episodesWatched)} />
          {stats.chaptersRead > 0 ? (
            <StatTile label="Chapters" value={String(stats.chaptersRead)} />
          ) : (
            <StatTile
              label="Days"
              value={
                stats.daysWatched >= 1 ? stats.daysWatched.toFixed(1) : stats.daysWatched.toFixed(2)
              }
            />
          )}
        </View>

        <Group title="Your library">
          <Row
            icon="stats-chart-outline"
            label="Stats"
            hint="Episodes, scores, genres"
            onPress={() => router.push('/stats')}
          />
          <Row
            icon="bookmarks-outline"
            label="Custom lists"
            hint="Beyond the six standard lists"
            onPress={() => router.push('/lists')}
          />
          <Row
            icon="swap-horizontal-outline"
            label="Import and export"
            hint="Take your data anywhere"
            onPress={() => router.push('/settings/data')}
          />
        </Group>

        <Group title="Connections">
          <Row
            icon="link-outline"
            label="AniList"
            hint={linked.anilist ? `Linked as ${linked.anilist.userName}` : 'Not linked'}
            onPress={() => router.push('/settings/account')}
          />
          <Row
            icon="notifications-outline"
            label="Notifications"
            hint="Airing alerts and quiet hours"
            onPress={() => router.push('/settings/notifications')}
          />
        </Group>

        <Group title="App">
          <Row
            icon="settings-outline"
            label="Settings"
            hint="Titles, scores, theme, motion"
            onPress={() => router.push('/settings')}
          />
          <Row
            icon="person-circle-outline"
            label="Account"
            hint="Sign in, sign out, delete account"
            onPress={() => router.push('/settings/account')}
          />
        </Group>

        <Text
          variant="labelSm"
          colour="onSurfaceVariant"
          align="center"
          style={{ marginTop: spacing.xl }}
        >
          {`Cliffhanger ${Constants.expoConfig?.version ?? ''} · Data from AniList and MyAnimeList`}
        </Text>
      </ScrollView>
    </Screen>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: spacing.md,
        borderRadius: radii.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.surfaceContainerHighest,
      }}
    >
      <Text variant="headlineMd">{value}</Text>
      <Text variant="mono" colour="onSurfaceVariant" uppercase>
        {label}
      </Text>
    </View>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.xl }}>
      <Text
        variant="mono"
        colour="onSurfaceVariant"
        uppercase
        style={{ paddingHorizontal: spacing.gutter, marginBottom: spacing.sm }}
      >
        {title}
      </Text>
      <View style={{ marginHorizontal: spacing.gutter, borderRadius: radii.md, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
