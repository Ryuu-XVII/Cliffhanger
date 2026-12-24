import { useRouter } from 'expo-router';
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { LibraryEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { openQuickAddForEntry } from '@/features/catalogue/quickAdd';
import { captureHero } from '@/features/title/hero';
import { totalUnits, unitNoun } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { ProgressBar } from '@/ui/Indicators';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

export const ROSTER_CARD_WIDTH = 140;
const ROSTER_COVER_HEIGHT = 200;

/**
 * A card in the "Still on the go" rail: poster, a signal progress line, title
 * and a mono counter. Tap opens the title; long-press changes its list.
 */
export function RosterCard({ entry }: { entry: LibraryEntry }) {
  const router = useRouter();
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const coverRef = useRef<View>(null);

  const title = resolveTitle(entry.snapshot.title, language);
  const total = totalUnits(entry);
  const noun = unitNoun(entry);
  const prefix = entry.mediaType === 'MANGA' ? 'Ch' : 'Ep';

  const open = useCallback(async () => {
    await captureHero(coverRef.current, entry.anilistId, entry.snapshot.coverImage);
    router.push({ pathname: '/title/[id]', params: { id: String(entry.anilistId) } });
  }, [router, entry.anilistId, entry.snapshot.coverImage]);

  return (
    <PressableScale
      onPress={open}
      onLongPress={() => openQuickAddForEntry(entry)}
      delayLongPress={280}
      accessibilityActions={[{ name: 'longpress', label: 'Change list' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'longpress') openQuickAddForEntry(entry);
      }}
      radiusFrom={radii.lg}
      nativeFeedback
      haptic={false}
      accessibilityLabel={`${title}, ${noun} ${entry.progress}${total ? ` of ${total}` : ''}`}
      style={styles.card}
    >
      <View ref={coverRef} collapsable={false}>
        <Cover
          uri={entry.snapshot.coverImage}
          width={ROSTER_CARD_WIDTH}
          height={ROSTER_COVER_HEIGHT}
          radius={radii.lg}
        />
      </View>

      <ProgressBar
        value={total ? entry.progress / total : 0}
        height={4}
        tint={colors.primary}
        trackColour="rgba(241,233,218,0.2)"
      />

      <Text variant="labelLg" numberOfLines={1} style={{ fontSize: 14 }}>
        {title}
      </Text>
      <Text variant="mono" uppercase colour="onSurfaceVariant" style={{ fontSize: 10.5, marginTop: -2 }}>
        {total ? `${prefix} ${entry.progress} / ${total}` : `${prefix} ${entry.progress}`}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { width: ROSTER_CARD_WIDTH, gap: 8 },
});
