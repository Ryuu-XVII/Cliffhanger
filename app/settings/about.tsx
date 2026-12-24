import Constants from 'expo-constants';
import { Platform, ScrollView, View } from 'react-native';

import { spacing } from '@/theme/tokens';
import { ScreenHeader } from '@/ui/Header';
import { Ledge } from '@/ui/Ledge';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';

/**
 * A personal-use app still benefits from knowing which build is on the
 * device when something looks wrong - version and build number are the two
 * facts worth asking for when diagnosing an issue after the fact.
 */
export default function AboutScreen() {
  const version = Constants.expoConfig?.version ?? '-';
  const buildNumber =
    Platform.OS === 'android'
      ? Constants.expoConfig?.android?.versionCode
      : Constants.expoConfig?.ios?.buildNumber;

  return (
    <Screen>
      <ScreenHeader title="About" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 20, gap: 10 }}>
          <Ledge progress={4} total={7} width={170} height={30} />
          <Text variant="display">Cliffhanger</Text>
          <Text variant="small" colour="onSurfaceVariant">
            {`Version ${version}${buildNumber ? ` (${buildNumber})` : ''}`}
          </Text>
          <Text variant="body">
            A personal anime and manga tracker built on AniList’s catalogue. No ads, no analytics, no
            account needed.
          </Text>
        </View>
        <Section title="Credits">
          <Text variant="body">
            Titles and artwork come from AniList. Extra scores and airing times come from Jikan and
            AnimeSchedule.
          </Text>
        </Section>
      </ScrollView>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
