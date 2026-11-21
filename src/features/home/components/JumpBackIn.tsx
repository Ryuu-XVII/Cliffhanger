import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { LibraryEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { openQuickAddForEntry } from '@/features/catalogue/quickAdd';
import { captureHero } from '@/features/title/hero';
import { haptics } from '@/motion';
import { totalUnits, unitNoun } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing, withAlpha } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, CircleButton } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { Glyph } from '@/ui/Icon';
import { ProgressBar } from '@/ui/Indicators';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

/** The Figma "Up next card" is 350 x 450; keep that proportion at any width. */
const HERO_ASPECT = 450 / 350;
/** Above this many units a segmented track turns to hairlines; fall back to a bar. */
const MAX_SEGMENTS = 26;

/**
 * The "Up next" card at the top of Home. It carries the single most likely
 * action in the app - log the next episode of the thing you are actually
 * watching - and puts it one tap from launch (F-05).
 */
export function JumpBackIn({ entry }: { entry: LibraryEntry }) {
  const router = useRouter();
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const { logEpisode } = useProgressActions();
  const heroRef = useRef<View>(null);
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = windowWidth - spacing.safeMargin * 2;
  const cardHeight = Math.round(cardWidth * HERO_ASPECT);

  const title = resolveTitle(entry.snapshot.title, language);
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const isManga = entry.mediaType === 'MANGA';
  const next = entry.progress + 1;
  const atEnd = total !== null && entry.progress >= total;
  const heroUri = entry.snapshot.coverImage ?? entry.snapshot.bannerImage;
  const minutes = isManga ? null : entry.snapshot.episodeMinutes;

  const metaParts = [
    `${isManga ? 'Chapter' : 'Episode'} ${atEnd ? entry.progress : next}${total ? ` of ${total}` : ''}`,
    minutes ? `${minutes} min` : null,
  ].filter(Boolean);

  const open = useCallback(async () => {
    await captureHero(heroRef.current, entry.anilistId, heroUri);
    router.push({ pathname: '/title/[id]', params: { id: String(entry.anilistId) } });
  }, [router, entry.anilistId, heroUri]);

  const actionLabel = atEnd
    ? `All ${noun}s watched`
    : `Mark ${isManga ? 'chapter' : 'episode'} ${next} ${isManga ? 'read' : 'watched'}`;

  return (
    <PressableScale
      onPress={open}
      onLongPress={() => openQuickAddForEntry(entry)}
      delayLongPress={280}
      accessibilityActions={[{ name: 'longpress', label: 'Change list' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openQuickAddForEntry(entry);
      }}
      scaleTo={0.99}
      rotateTo={0}
      radiusFrom={radii.xl}
      radiusTo={radii.xl}
      accessibilityLabel={`Up next: ${title}`}
      accessibilityHint={`Opens details for ${title}`}
      style={[styles.card, { height: cardHeight, backgroundColor: colors.surfaceContainerLow }]}
    >
      <View ref={heroRef} collapsable={false} style={StyleSheet.absoluteFill}>
        <Cover uri={heroUri} radius={0} accessibilityLabel={`${title} artwork`} priority="high" />
      </View>

      {/* The oversized italic episode numeral from the mock, ghosted over the art. */}
      <Text
        variant="displayItalic"
        pointerEvents="none"
        accessible={false}
        numberOfLines={1}
        style={[
          styles.numeral,
          {
            top: cardHeight * 0.08,
            left: cardWidth * 0.08,
            fontSize: cardHeight * 0.62,
            lineHeight: cardHeight * 0.72,
          },
        ]}
      >
        {String(atEnd ? entry.progress : next).padStart(2, '0')}
      </Text>

      {/* Ink scrim from the Figma frame: clear for the top third, then a fast
          fall to near-solid behind the type. */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          withAlpha(colors.background, 0),
          withAlpha(colors.background, 0.92),
          withAlpha(colors.background, 0.98),
        ]}
        locations={[0, 0.55, 1]}
        style={[styles.scrim, { height: (cardHeight * 330) / 450 }]}
      />

      <View style={[styles.badge, { borderColor: 'rgba(241,233,218,0.18)' }]}>
        <View style={[styles.badgeDot, { backgroundColor: colors.primary }]} />
        <Text variant="mono" uppercase style={{ letterSpacing: 1.1 }}>
          Up next
        </Text>
      </View>

      <View style={styles.content}>
        <Text variant="mono" uppercase colour="secondary">
          {metaParts.join('  ·  ')}
        </Text>

        <Text variant="displayItalic" numberOfLines={3}>
          {title}
        </Text>

        {total && total <= MAX_SEGMENTS ? (
          <View
            style={styles.segments}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${entry.progress} of ${total} ${noun}s`}
          >
            {Array.from({ length: total }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.segment,
                  {
                    backgroundColor:
                      index < entry.progress ? colors.onSurface : 'rgba(241,233,218,0.22)',
                  },
                ]}
              />
            ))}
          </View>
        ) : (
          <ProgressBar
            value={total ? entry.progress / total : 0}
            height={4}
            tint={colors.onSurface}
            trackColour="rgba(241,233,218,0.22)"
            accessibilityLabel={total ? `${entry.progress} of ${total} ${noun}s` : `${entry.progress} ${noun}s`}
          />
        )}

        <View style={styles.actions}>
          <Button
            large
            label={actionLabel}
            disabled={atEnd}
            onPress={() => {
              haptics.tick();
              logEpisode(entry.anilistId);
            }}
            icon={<Glyph name="plus" size={22} color={colors.inverseOnSurface} strokeWidth={2.4} />}
            style={{ flex: 1 }}
            accessibilityHint={`Logs one ${noun} of ${title}`}
          />
          <CircleButton size={56} tone="glass" accessibilityLabel={`Open ${title}`} onPress={open}>
            <Glyph name="arrowUpRight" size={22} color={colors.onSurface} strokeWidth={2} />
          </CircleButton>
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.safeMargin,
    borderRadius: radii.xl,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  numeral: {
    position: 'absolute',
    color: 'rgba(241,233,218,0.12)',
    letterSpacing: -4,
  },
  badge: {
    position: 'absolute',
    top: 18,
    left: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: 'rgba(14,13,11,0.55)',
  },
  badgeDot: { width: 8, height: 8, borderRadius: 4 },
  content: {
    paddingHorizontal: 22,
    paddingBottom: 22,
    gap: 12,
  },
  segments: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
