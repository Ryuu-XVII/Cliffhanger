import { useMemo } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { STATUS_LABELS, STATUS_ORDER } from '@/data/models';
import { formatScore } from '@/data/score';
import { resolveTitle } from '@/data/titles';
import { formatLabel } from '@/data/transforms';
import { computeStats } from '@/features/stats/compute';
import { RollingNumber } from '@/fx/RollingNumber';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipGroup } from '@/ui/Chip';
import { ScreenHeader } from '@/ui/Header';
import { BlockBar, BlockColumns } from '@/ui/Ledge';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/** F-19. Every chart is made of the same blocks as the episode ledge. */
const MAX_COLUMN = 8;

export default function StatsScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const entries = useLibraryStore((state) => state.entries);
  const scoreFormat = useSettingsStore((state) => state.settings.scoreFormat);
  const titleLanguage = useSettingsStore((state) => state.settings.titleLanguage);

  const stats = useMemo(() => computeStats(Object.values(entries)), [entries]);
  const barWidth = width - spacing.gutter * 2;

  if (stats.totalEntries === 0) {
    return (
      <Screen>
        <ScreenHeader title="Stats" showBack />
        <EmptyState
          title="Nothing to measure yet"
          message="Log a few episodes and this fills up with your watch history."
        />
      </Screen>
    );
  }

  const totals: Array<[value: string, label: string]> = [
    [stats.episodesWatched.toLocaleString('en-GB'), 'Episodes'],
    [stats.daysWatched >= 1 ? stats.daysWatched.toFixed(1) : stats.daysWatched.toFixed(2), 'Days watched'],
    [stats.meanScore === null ? '–' : formatScore(stats.meanScore, scoreFormat), 'Average score'],
    [`${Math.round(stats.completionRate * 100)}%`, 'Finished what you started'],
  ];
  if (stats.chaptersRead > 0) {
    totals.push(
      [stats.chaptersRead.toLocaleString('en-GB'), 'Chapters'],
      [stats.totalEntries.toLocaleString('en-GB'), 'Titles'],
    );
  }
  const tallest = Math.max(...stats.scoreHistogram.map((bar) => bar.count), 1);
  const perBlock = Math.max(1, Math.ceil(tallest / MAX_COLUMN));

  return (
    <Screen>
      <ScreenHeader title="Stats" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: 14,
            rowGap: 18,
            paddingHorizontal: spacing.gutter,
            paddingTop: 4,
          }}
        >
          {totals.map(([value, label], index) => (
            <View
              key={label}
              accessible
              accessibilityLabel={`${label} ${value}`}
              style={{ width: (barWidth - 14) / 2 }}
            >
              <RollingNumber variant="display" value={value} delay={index * 90} />
              <Text variant="small" colour="onSurfaceVariant">{label}</Text>
            </View>
          ))}
        </View>

        <Section title="Your lists" gap={14} style={{ paddingTop: 32 }}>
          {STATUS_ORDER.filter((status) => stats.statusCounts[status] > 0).map((status) => (
            <Share
              key={status}
              label={STATUS_LABELS[status]}
              value={String(stats.statusCounts[status])}
              share={stats.statusCounts[status] / stats.totalEntries}
              width={barWidth}
            />
          ))}
        </Section>

        {stats.scoredCount > 0 ? (
          <Section title="How you score" gap={14} style={{ paddingTop: 32 }}>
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
              <BlockColumns
                gap={6}
                accessibilityLabel={`Scores out of 10. ${stats.scoreHistogram
                  .filter((bar) => bar.count > 0)
                  .map((bar) => `${bar.bucket / 10}: ${bar.count}`)
                  .join(', ')}`}
                columns={stats.scoreHistogram.map((bar) => ({
                  key: String(bar.bucket),
                  label: String(bar.bucket / 10),
                  blocks: Math.ceil(bar.count / perBlock),
                }))}
              />
              <Text variant="small" colour="onSurfaceVariant">
                {`Your tallest column is ${tallest} ${tallest === 1 ? 'title' : 'titles'}.`}
              </Text>
            </View>
          </Section>
        ) : null}

        {stats.genreBreakdown.length > 0 ? (
          <Section title="Genres" gap={14} style={{ paddingTop: 32 }}>
            {stats.genreBreakdown.map((genre) => (
              <Share
                key={genre.genre}
                label={genre.genre}
                value={`${Math.round(genre.share * 100)}%`}
                share={genre.share}
                width={barWidth}
              />
            ))}
          </Section>
        ) : null}

        {stats.formatBreakdown.length > 0 ? (
          <Section title="Formats" gap={14} style={{ paddingTop: 32 }}>
            <ChipGroup>
              {stats.formatBreakdown.map((item) => (
                <Chip key={item.format} label={`${formatLabel(item.format)} ${item.count}`} />
              ))}
            </ChipGroup>
          </Section>
        ) : null}

        <Section title="Rewatches" gap={4} style={{ paddingTop: 32 }}>
          <Text variant="body">
            {stats.rewatchTotal === 0
              ? 'No rewatches yet.'
              : `${stats.rewatchTotal} ${stats.rewatchTotal === 1 ? 'rewatch' : 'rewatches'}${
                  stats.mostRewatched
                    ? `, most of ${resolveTitle(stats.mostRewatched.snapshot.title, titleLanguage)}`
                    : ''
                }.`}
          </Text>
          <Text variant="small" colour="onSurfaceVariant">
            Days watched uses each title’s runtime, or 24 minutes an episode and 105 a film when that isn’t known.
          </Text>
        </Section>
      </ScrollView>
    </Screen>
  );
}

function Share({ label, value, share, width }: { label: string; value: string; share: number; width: number }) {
  return (
    <View style={{ gap: 7 }} accessible accessibilityLabel={`${label} ${value}`}>
      <View style={{ flexDirection: 'row' }}>
        <Text variant="row" style={{ flex: 1 }}>{label}</Text>
        <Text variant="body" colour="onSurfaceVariant">{value}</Text>
      </View>
      <BlockBar share={share} width={width} />
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
