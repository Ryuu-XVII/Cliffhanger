import { useMemo, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

import { STATUS_LABELS, STATUS_ORDER } from '@/data/models';
import { formatScore } from '@/data/score';
import { resolveTitle } from '@/data/titles';
import { formatLabel } from '@/data/transforms';
import { computeStats } from '@/features/stats/compute';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { ScreenHeader } from '@/ui/Header';
import { STATUS_COLOURS } from '@/ui/Indicators';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/**
 * F-19. Charts are drawn with plain SVG rather than a charting dependency: the
 * shapes are simple, and every mark can then use the theme accent so the
 * screen reads as part of the same system.
 */

const HISTOGRAM_HEIGHT = 140;
const HISTOGRAM_BASELINE = 130;
const HISTOGRAM_MAX_BAR = 120;
const HISTOGRAM_BAR_GAP = 4;

const REWATCH_RING_RADIUS = 26;
const REWATCH_RING_CIRCUMFERENCE = 2 * Math.PI * REWATCH_RING_RADIUS;

export default function StatsScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const entries = useLibraryStore((state) => state.entries);
  const scoreFormat = useSettingsStore((state) => state.settings.scoreFormat);
  const titleLanguage = useSettingsStore((state) => state.settings.titleLanguage);

  const stats = useMemo(() => computeStats(Object.values(entries)), [entries]);
  const chartWidth = width - spacing.gutter * 2 - spacing.md * 2;

  if (stats.totalEntries === 0) {
    return (
      <Screen>
        <ScreenHeader title="Stats" showBack />
        <EmptyState
          icon="stats-chart-outline"
          title="Nothing to measure yet"
          message="Log a few episodes and this fills up with your watch history."
        />
      </Screen>
    );
  }

  const maxHistogram = Math.max(...stats.scoreHistogram.map((bar) => bar.count), 1);
  const totalStatus = Object.values(stats.statusCounts).reduce((sum, count) => sum + count, 0);

  return (
    <Screen>
      <ScreenHeader title="Stats" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl * 2 }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.gutter }}>
          <Tile label="Episodes" value={String(stats.episodesWatched)} />
          {stats.chaptersRead > 0 ? (
            <Tile label="Chapters" value={String(stats.chaptersRead)} />
          ) : (
            <Tile
              label="Days watched"
              value={
                stats.daysWatched >= 1 ? stats.daysWatched.toFixed(1) : stats.daysWatched.toFixed(2)
              }
              hint="Estimated"
            />
          )}
        </View>

        {stats.chaptersRead > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              gap: spacing.sm,
              paddingHorizontal: spacing.gutter,
              marginTop: spacing.sm,
            }}
          >
            <Tile
              label="Days watched"
              value={
                stats.daysWatched >= 1 ? stats.daysWatched.toFixed(1) : stats.daysWatched.toFixed(2)
              }
              hint="Anime only"
            />
            <Tile label="Titles" value={String(stats.totalEntries)} />
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.gutter, marginTop: spacing.sm }}>
          <Tile
            label="Mean score"
            value={stats.meanScore === null ? '--' : formatScore(stats.meanScore, scoreFormat)}
            hint={`${stats.scoredCount} scored`}
          />
          <Tile
            label="Completion"
            value={`${Math.round(stats.completionRate * 100)}%`}
            hint="Of everything started"
          />
        </View>

        <Card title="Your lists">
          {STATUS_ORDER.map((status) => {
            const count = stats.statusCounts[status];
            const share = totalStatus > 0 ? count / totalStatus : 0;
            return (
              <View key={status} style={{ marginBottom: spacing.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text variant="bodyMd">{STATUS_LABELS[status]}</Text>
                  <Text variant="bodyMd" colour="onSurfaceVariant">
                    {String(count)}
                  </Text>
                </View>
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    marginTop: 4,
                    backgroundColor: 'rgba(241,233,218,0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${Number((share * 100).toFixed(1))}%`,
                      height: '100%',
                      backgroundColor: STATUS_COLOURS[status],
                    }}
                  />
                </View>
              </View>
            );
          })}
        </Card>

        <Card title="Score spread" hint="How you rate, out of 100">
          <Svg width={chartWidth} height={HISTOGRAM_HEIGHT}>
            {stats.scoreHistogram.map((bar, index) => {
              const slotWidth = chartWidth / stats.scoreHistogram.length;
              const height = (bar.count / maxHistogram) * HISTOGRAM_MAX_BAR;
              return (
                <Rect
                  key={bar.bucket}
                  x={index * slotWidth}
                  y={HISTOGRAM_BASELINE - height}
                  width={slotWidth - HISTOGRAM_BAR_GAP}
                  height={Math.max(height, bar.count > 0 ? 3 : 1)}
                  rx={3}
                  fill={bar.count > 0 ? colors.primary : 'rgba(241,233,218,0.07)'}
                />
              );
            })}
          </Svg>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="labelSm" colour="onSurfaceVariant">
              10
            </Text>
            <Text variant="labelSm" colour="onSurfaceVariant">
              100
            </Text>
          </View>
        </Card>

        <Card title="Genres" hint="Across everything in your library">
          {stats.genreBreakdown.map((genre) => (
            <View key={genre.genre} style={{ marginBottom: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="bodyMd">{genre.genre}</Text>
                <Text variant="bodyMd" colour="onSurfaceVariant">
                  {`${Math.round(genre.share * 100)}%`}
                </Text>
              </View>
              <View
                style={{
                  height: 6,
                  borderRadius: 3,
                  marginTop: 4,
                  backgroundColor: 'rgba(241,233,218,0.08)',
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${Number((genre.share * 100).toFixed(1))}%`,
                    height: '100%',
                    backgroundColor: colors.primary,
                  }}
                />
              </View>
            </View>
          ))}
        </Card>

        {stats.formatBreakdown.length > 0 ? (
          <Card title="Formats" hint="What your library is made of">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {stats.formatBreakdown.map((item) => (
                <View
                  key={item.format}
                  style={{
                    paddingHorizontal: spacing.sm + 2,
                    paddingVertical: 6,
                    borderRadius: radii.full,
                    backgroundColor: colors.surfaceContainerHigh,
                  }}
                >
                  <Text variant="labelSm">{`${formatLabel(item.format)} · ${item.count}`}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        <Card title="Rewatches">
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Svg width={64} height={64}>
              <Circle
                cx={32}
                cy={32}
                r={REWATCH_RING_RADIUS}
                stroke="rgba(241,233,218,0.08)"
                strokeWidth={6}
                fill="none"
              />
              <Circle
                cx={32}
                cy={32}
                r={REWATCH_RING_RADIUS}
                stroke={colors.tertiary}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={REWATCH_RING_CIRCUMFERENCE}
                strokeDashoffset={
                  REWATCH_RING_CIRCUMFERENCE *
                  (1 - Math.min(1, stats.rewatchTotal / Math.max(stats.totalEntries, 1)))
                }
                transform="rotate(-90 32 32)"
              />
            </Svg>
            <View style={{ marginLeft: spacing.md, flex: 1 }}>
              <Text variant="headlineMd">{String(stats.rewatchTotal)}</Text>
              <Text variant="labelSm" colour="onSurfaceVariant">
                {stats.rewatchTotal === 1 ? 'rewatch logged' : 'rewatches logged'}
              </Text>
              {stats.mostRewatched ? (
                <Text variant="labelSm" colour="onSurfaceVariant" numberOfLines={1} style={{ marginTop: 2 }}>
                  {`Most: ${resolveTitle(stats.mostRewatched.snapshot.title, titleLanguage)}`}
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        <Text
          variant="labelSm"
          colour="onSurfaceVariant"
          style={{ paddingHorizontal: spacing.gutter, marginTop: spacing.lg }}
        >
          Days watched assumes 24 minutes an episode and 105 minutes a film, since AniList does not
          publish a runtime for every entry.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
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
      <Text variant="displayLg">{value}</Text>
      <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginTop: 6 }}>
        {label}
      </Text>
      {hint ? (
        <Text variant="bodySm" colour={colors.outline} style={{ marginTop: 2 }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        marginHorizontal: spacing.gutter,
        marginTop: spacing.md,
        padding: spacing.md,
        borderRadius: radii.lg,
        backgroundColor: colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: colors.surfaceContainerHighest,
      }}
    >
      <Text variant="headlineMd">{title}</Text>
      {hint ? (
        <Text variant="labelSm" colour="onSurfaceVariant" style={{ marginBottom: spacing.md }}>
          {hint}
        </Text>
      ) : (
        <View style={{ height: spacing.md }} />
      )}
      {children}
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
