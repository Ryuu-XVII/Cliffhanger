import { useRouter } from 'expo-router';
import React, { memo, useCallback, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { AniListMediaLite } from '@/api/anilist/types';
import { getMedia } from '@/api/anilist';
import { formatLabel } from '@/data/transforms';
import { resolveTitle } from '@/data/titles';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { aspect, radii, spacing } from '@/theme/tokens';
import { Cover } from '@/ui/Cover';
import { PressableScale } from '@/ui/PressableScale';
import { ScoreBadge, StatusDot } from '@/ui/Indicators';
import { Text } from '@/ui/Text';
import { captureHero } from '@/features/title/hero';
import { openQuickAddForMedia } from '@/features/catalogue/quickAdd';

/**
 * The poster card used by Discover, Search and the season browser. Cover art is
 * the primary material, so the card frames it and adds only what a decision
 * needs: score, format, and whether it is already in the library.
 */
export interface MediaCardProps {
  media: AniListMediaLite | {
    id: number;
    title: AniListMediaLite['title'];
    coverImage: Pick<NonNullable<AniListMediaLite['coverImage']>, 'large' | 'extraLarge'> | null;
    caption: string;
  };
  width: number;
  /** Drives the in-card parallax during scroll (§9). */
  scrollY?: SharedValue<number>;
  itemOffset?: number;
  showMeta?: boolean;
  thumbnail?: boolean;
  style?: ViewStyle;
}

export const MediaCard = memo(function MediaCard({
  media,
  width,
  scrollY,
  itemOffset,
  showMeta = true,
  thumbnail = false,
  style,
}: MediaCardProps) {
  const router = useRouter();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const entry = useLibraryStore((state) => state.entries[String(media.id)]);
  const coverRef = useRef<View>(null);

  const title = resolveTitle(media.title, language);
  const height = width / aspect.cover;
  const score = 'averageScore' in media && media.averageScore ? (media.averageScore / 10).toFixed(1) : null;
  const { large, extraLarge } = media.coverImage ?? {};
  const coverUri = (thumbnail ? large ?? extraLarge : extraLarge ?? large) ?? null;

  const open = useCallback(async () => {
    await captureHero(coverRef.current, media.id, coverUri);
    router.push({ pathname: '/title/[id]', params: { id: String(media.id) } });
  }, [router, media.id, coverUri]);

  /*
   * Filing a title is the action people repeat most while browsing, and it used
   * to cost a trip into the detail screen and back every time. The sheet itself
   * is hosted once at the root - see features/catalogue/quickAdd.
   */
  const quickAdd = useCallback(() => {
    if ('caption' in media) {
      void getMedia(media.id).then(openQuickAddForMedia).catch(() => {
        toast.error('Could not load this title. Try again.');
      });
    } else {
      openQuickAddForMedia(media);
    }
  }, [media]);

  return (
    <PressableScale
      onPress={open}
      onLongPress={quickAdd}
      delayLongPress={280}
      unstable_pressDelay={thumbnail ? 55 : undefined}
      /*
       * A long press is invisible to a screen reader, so the same action is
       * published as an accessibility action. Without this the quick sheet is
       * simply unreachable with TalkBack or VoiceOver on.
       */
      accessibilityActions={[{ name: 'longpress', label: 'Add to a list' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') quickAdd();
      }}
      style={[{ width }, style ?? {}]}
      radiusFrom={radii.lg}
      nativeFeedback={thumbnail}
      haptic={!thumbnail}
      rotateTo={0}
      accessibilityLabel={title}
      accessibilityHint={`Opens details for ${title}. Long press to change its list.`}
    >
      <View ref={coverRef} collapsable={false} style={{ width, height }}>
        <Cover
          uri={coverUri}
          width={width}
          height={height}
          radius={radii.lg}
          scrollY={scrollY}
          itemOffset={itemOffset}
          thumbnail={thumbnail}
        />

        {score ? (
          <ScoreBadge score={score} compact style={{ position: 'absolute', top: spacing.sm, right: spacing.sm }} />
        ) : null}

        {entry ? (
          <View
            accessible
            accessibilityLabel={'In your library'}
            style={{
              position: 'absolute',
              top: spacing.sm,
              left: spacing.sm,
              padding: 5,
              borderRadius: radii.full,
              backgroundColor: 'rgba(14,13,11,0.65)',
            }}
          >
            <StatusDot status={entry.status} size={7} />
          </View>
        ) : null}
      </View>

      <Text variant="labelLg" numberOfLines={2} style={{ marginTop: spacing.sm, fontSize: 14 }}>
        {title}
      </Text>

      {showMeta ? (
        <Text variant="mono" uppercase colour="onSurfaceVariant" numberOfLines={1} style={{ marginTop: 4, fontSize: 10.5 }}>
          {'caption' in media ? media.caption : [formatLabel(media.format), media.seasonYear ?? media.startDate?.year ?? null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}
    </PressableScale>
  );
});
