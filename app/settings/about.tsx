import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Platform, ScrollView, View } from 'react-native';

import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { ScreenHeader } from '@/ui/Header';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/**
 * A personal-use app still benefits from knowing which build is on the
 * device when something looks wrong - version and build number are the two
 * facts worth asking for when diagnosing an issue after the fact.
 */
export default function AboutScreen() {
  const { colors } = useTheme();
  const version = Constants.expoConfig?.version ?? '-';
  const buildNumber =
    Platform.OS === 'android'
      ? Constants.expoConfig?.android?.versionCode
      : Constants.expoConfig?.ios?.buildNumber;

  return (
    <Screen>
      <ScreenHeader title="About" showBack />

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.gutter, paddingBottom: spacing.xl * 2 }}>
        <View
          style={{
            padding: spacing.lg,
            borderRadius: radii.lg,
            backgroundColor: colors.surfaceContainerLow,
            borderWidth: 1,
            borderColor: colors.surfaceContainerHighest,
            alignItems: 'center',
          }}
        >
          <Image
            source={require('../../assets/brand-logo.png')}
            style={{ width: '100%', maxWidth: 300, aspectRatio: 940 / 232 }}
            contentFit="contain"
            accessible
            accessibilityLabel="Cliffhanger"
          />
          <Text variant="labelSm" colour="onSurfaceVariant" style={{ marginTop: spacing.xs }}>
            {`Version ${version}${buildNumber ? ` (${buildNumber})` : ''}`}
          </Text>
        </View>

        <Text variant="bodyMd" style={{ marginTop: spacing.xl, lineHeight: 22 }}>
          A personal anime and manga tracker, built on AniList's catalogue. No ads, no analytics,
          no accounts required.
        </Text>

        <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>
          Credits
        </Text>
        <Text variant="bodyMd" style={{ lineHeight: 22 }}>
          Title metadata and artwork from AniList. Supplementary scores and airing times from
          Jikan and AnimeSchedule.
        </Text>
      </ScrollView>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
