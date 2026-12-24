import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { supabaseConfigured } from '@/data/supabase';
import { isActiveEntry } from '@/data/models';
import { formatScore } from '@/data/score';
import { completionsByMonth, computeStats } from '@/features/stats/compute';
import { BlockPile, MAX_PILE } from '@/fx/BlockPile';
import { RollingNumber } from '@/fx/RollingNumber';
import { useReducedMotion } from '@/motion';
import { displayName, useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, IconButton } from '@/ui/Button';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { BlockColumns } from '@/ui/Ledge';
import { PullToRefresh } from '@/ui/PullToRefresh';
import { Row } from '@/ui/Row';
import { Screen, TAB_CONTENT_END } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { relativeTime } from '@/utils/time';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Taller than this and the chart outgrows the screen, so a block stands for more. */
const MAX_COLUMN = 8;

/**
 * The hub for everything that is not a title: what your watching adds up to,
 * linked services, and the doors to settings and data.
 */
export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const isAnonymous = useAuthStore((state) => state.isAnonymous);
  const linked = useAuthStore((state) => state.linked);
  const name = useAuthStore(displayName);
  const entries = useLibraryStore((state) => state.entries);
  const lists = useLibraryStore((state) => state.lists);
  const lastSyncedAt = useLibraryStore((state) => state.lastSyncedAt);
  const sync = useLibraryStore((state) => state.sync);
  const pending = useLibraryStore((state) => state.pending);
  const scoreFormat = useSettingsStore((state) => state.settings.scoreFormat);

  const stats = useMemo(() => computeStats(Object.values(entries)), [entries]);
  const months = useMemo(
    () => completionsByMonth(Object.values(entries), new Date().getFullYear()),
    [entries],
  );
  const reduced = useReducedMotion();
  // Finished ones are solid, what you're watching is yellow, the rest wait.
  const pile = useMemo(
    () => Object.values(entries)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_PILE)
      .map((entry) => (isActiveEntry(entry) ? colors.next : entry.status === 'COMPLETED' ? colors.watched : colors.unwatched)),
    [entries, colors],
  );
  const perBlock = Math.max(1, Math.ceil(Math.max(...months) / MAX_COLUMN));
  const finished = months.reduce((sum, count) => sum + count, 0);

  function syncStatusLabel(): string {
    if (isAnonymous) {
      return supabaseConfigured ? 'Your library is on this device only' : 'Add Supabase config to sync';
    }
    if (pending > 0) return `${pending} ${pending === 1 ? 'change' : 'changes'} waiting to sync`;
    return lastSyncedAt ? `Synced ${relativeTime(lastSyncedAt)}` : 'Not synced yet';
  }

  return (
    <Screen motion="tab">
      <ScreenHeader
        title={name}
        right={<IconButton icon="settings" accessibilityLabel="Settings" onPress={() => router.push('/settings')} />}
      />

      <PullToRefresh onRefresh={sync} contentContainerStyle={{ paddingBottom: TAB_CONTENT_END }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 2, gap: 14 }}>
          <Text variant="body">{timeSpent(stats.daysWatched)}</Text>
          <View style={{ flexDirection: 'row', paddingTop: 6 }}>
            <Total value={stats.totalEntries.toLocaleString('en-GB')} label="Titles" />
            <Total value={stats.episodesWatched.toLocaleString('en-GB')} label="Episodes" />
            <Total
              value={stats.meanScore === null ? '–' : formatScore(stats.meanScore, scoreFormat)}
              label="Average score"
            />
          </View>
          {isAnonymous ? (
            <Button label="Sign in or create account" onPress={() => router.push('/auth')} fullWidth />
          ) : null}
        </View>

        {pile.length > 0 && !reduced ? (
          <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 32, gap: 14 }}>
            <SectionHeader title="Your pile" hint="A block for every title. Tilt, poke or fling them." inset={false} />
            <BlockPile colours={pile} label={`${pile.length} blocks, one for each title`} />
          </View>
        ) : null}

        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 32, gap: 14 }}>
          <SectionHeader
            title="Finished this year"
            actionLabel="All stats"
            onAction={() => router.push('/stats')}
            inset={false}
          />
          <View
            style={{
              gap: 14,
              paddingHorizontal: 16,
              paddingTop: 18,
              paddingBottom: 14,
              borderRadius: radii.xl,
              backgroundColor: colors.surfaceContainerLow,
            }}
          >
            {finished > 0 ? (
              <BlockColumns
                accessibilityLabel={`Titles finished by month. ${months
                  .map((count, index) => (count > 0 ? `${MONTHS[index]} ${count}` : null))
                  .filter(Boolean)
                  .join(', ')}`}
                columns={months.map((count, index) => ({
                  key: MONTHS[index] as string,
                  label: (MONTHS[index] as string).charAt(0),
                  blocks: Math.ceil(count / perBlock),
                  emphasised: index === new Date().getMonth(),
                }))}
              />
            ) : null}
            <Text variant="small" colour="onSurfaceVariant">
              {finished === 0
                ? 'Finish a title and it starts stacking up here.'
                : perBlock === 1 ? 'Each block is one title.' : `Each block is ${perBlock} titles.`}
            </Text>
          </View>
        </View>

        <Section title="Your library" gap={4} style={{ paddingTop: 30 }}>
          <Row icon="chart" label="Stats" hint="Episodes, scores and genres" onPress={() => router.push('/stats')} />
          <Row
            icon="list"
            label="Custom lists"
            hint={lists.length === 0 ? 'Group titles your own way' : `${lists.length} ${lists.length === 1 ? 'list' : 'lists'}`}
            onPress={() => router.push('/lists')}
          />
          <Row
            icon="swap"
            label="Import and export"
            hint="Take your data anywhere"
            onPress={() => router.push('/settings/data')}
          />
        </Section>

        <Section title="App" gap={4} style={{ paddingTop: 22 }}>
          <Row
            icon="link"
            label="AniList"
            hint={linked.anilist ? `Linked as ${linked.anilist.userName}` : 'Not linked'}
            onPress={() => router.push('/settings/account')}
          />
          <Row
            icon="bell"
            label="Notifications"
            hint="Airing alerts and quiet hours"
            onPress={() => router.push('/settings/notifications')}
          />
          <Row icon="user" label="Account" hint={syncStatusLabel()} onPress={() => router.push('/settings/account')} />
        </Section>

        <Text variant="small" colour="onSurfaceVariant" style={{ paddingHorizontal: spacing.gutter, paddingTop: 14 }}>
          {`Data from AniList and MyAnimeList. Version ${Constants.expoConfig?.version ?? ''}`}
        </Text>
      </PullToRefresh>
    </Screen>
  );
}

function timeSpent(days: number): string {
  if (days <= 0) return 'Log an episode and your totals start here.';
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `You’ve spent ${hours} ${hours === 1 ? 'hour' : 'hours'} watching anime so far.`;
  }
  const whole = Math.round(days);
  return `You’ve spent ${whole} ${whole === 1 ? 'day' : 'days'} of your life watching anime.`;
}

function Total({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${label} ${value}`}>
      <RollingNumber variant="displayMd" value={value} />
      <Text variant="small" colour="onSurfaceVariant">{label}</Text>
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
