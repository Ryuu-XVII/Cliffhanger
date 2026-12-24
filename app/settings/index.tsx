import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { cacheClear } from '@/api/cache';
import type { ScoreFormat, ThemeId, TitleLanguage } from '@/data/models';
import { revealTheme } from '@/fx/themeReveal';
import { Stagger, useReducedMotion } from '@/motion';
import { resetOnboarding } from '@/features/onboarding/state';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { accents, radii, spacing, type AccentId } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { ScreenHeader } from '@/ui/Header';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { PressableScale } from '@/ui/PressableScale';
import { Row, ToggleRow } from '@/ui/Row';
import { Section } from '@/ui/Section';

/** 'obsidian' is the stored id for Night. */
const THEMES: Array<[ThemeId, string]> = [
  ['obsidian', 'Night'],
  ['day', 'Day'],
  ['oled', 'Black'],
];

const STREAMING_REGIONS: Array<[string, string]> = [
  ['ZA', 'South Africa'],
  ['US', 'United States'],
  ['GB', 'United Kingdom'],
  ['JP', 'Japan'],
];

/**
 * F-11 title language, F-06 score format, F-28 theming, plus the motion and
 * haptics switches that back the reduced-motion requirement in §9.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);

  const knownRegion = STREAMING_REGIONS.some(([code]) => code === settings.streamingRegion);
  const [customRegion, setCustomRegion] = useState(knownRegion ? '' : settings.streamingRegion);

  return (
    <Screen>
      <ScreenHeader title="Settings" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl * 2 }}>
        <Stagger>
        <Section
          title="Title language"
          hint="Used everywhere, alerts included."
          first
        >
          <ChipGroup>
            {(
              [
                ['english', 'English'],
                ['romaji', 'Romaji'],
                ['native', 'Japanese'],
              ] as Array<[TitleLanguage, string]>
            ).map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={settings.titleLanguage === value}
                onPress={() => update({ titleLanguage: value })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Score format">
          <ChipGroup>
            {(
              [
                ['POINT_10', '10 point'],
                ['POINT_100', '100 point'],
                ['POINT_5', '5 star'],
              ] as Array<[ScoreFormat, string]>
            ).map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={settings.scoreFormat === value}
                onPress={() => update({ scoreFormat: value })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Theme">
          <ChipGroup>
            {THEMES.map(([id, label]) => (
              <Chip key={id} label={label} selected={settings.theme === id} onPress={(event) => {
                  if (settings.theme === id) return;
                  const { pageX, pageY } = event.nativeEvent;
                  void (reduced ? update({ theme: id }) : revealTheme(pageX, pageY, () => update({ theme: id })));
                }} />
            ))}
          </ChipGroup>
          <Text variant="small" colour="onSurfaceVariant">Next episode colour</Text>
          <View style={{ flexDirection: 'row', gap: 12 }} accessibilityRole="radiogroup">
            {(Object.keys(accents) as AccentId[]).map((id) => {
              const selected = settings.accent === id;
              return (
                <PressableScale
                  key={id}
                  onPress={() => update({ accent: id })}
                  scaleTo={0.9}
                  rotateTo={0}
                  accessibilityRole="radio"
                  accessibilityLabel={accents[id].label}
                  accessibilityState={{ selected, checked: selected }}
                  style={{
                    margin: -3,
                    borderWidth: 3,
                    borderColor: selected ? colors.onSurface : 'transparent',
                    borderRadius: radii.art + 3,
                  }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: radii.art, backgroundColor: accents[id].next }} />
                </PressableScale>
              );
            })}
          </View>
        </Section>

        <Section title="Motion and feedback">
          <ToggleRow
            label="Reduce motion"
            hint="Also follows your device setting."
            value={settings.reduceMotion}
            onChange={(value) => update({ reduceMotion: value })}
          />
          <ToggleRow
            label="Haptics"
            hint="The tick when you log an episode."
            value={settings.hapticsEnabled}
            onChange={(value) => update({ hapticsEnabled: value })}
          />
        </Section>

        <Section title="Content">
          <ToggleRow
            label="Show adult titles"
            value={settings.showAdult}
            onChange={(value) => update({ showAdult: value })}
          />
        </Section>

        <Section title="Streaming region" hint="Puts links that work where you are first.">
          <ChipGroup>
            {STREAMING_REGIONS.map(([code, label]) => (
              <Chip
                key={code}
                label={label}
                selected={settings.streamingRegion === code}
                onPress={() => {
                  setCustomRegion('');
                  update({ streamingRegion: code });
                }}
              />
            ))}
          </ChipGroup>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field
              value={customRegion}
              onChangeText={(value) => setCustomRegion(value.toUpperCase())}
              placeholder="Another country code, like DE"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={2}
              accessibilityLabel="Custom streaming region code"
              style={{ flex: 1 }}
            />
            <Button
              label="Set"
              variant="secondary"
              disabled={customRegion.trim().length !== 2}
              onPress={() => {
                update({ streamingRegion: customRegion.trim() });
                toast.success('Streaming region updated');
              }}
            />
          </View>
        </Section>

        <Section title="More" gap={2}>
          <Row
            icon="bell"
            label="Notifications"
            hint="Airing alerts and quiet hours"
            onPress={() => router.push('/settings/notifications')}
          />
          <Row
            icon="swap"
            label="Import and export"
            hint="JSON and MyAnimeList XML"
            onPress={() => router.push('/settings/data')}
          />
          <Row
            icon="user"
            label="Account"
            hint="Sign in, linked services, deletion"
            onPress={() => router.push('/settings/account')}
          />
          <Row
            icon="shield"
            label="Privacy"
            hint="What we store, and what we never collect"
            onPress={() => router.push('/settings/privacy')}
          />
          <Row
            icon="refresh"
            label="Replay the intro"
            hint="Shows next time you open the app"
            onPress={() => {
              resetOnboarding();
              toast.show('The intro will show next launch');
            }}
          />
          <Row
            icon="trash"
            label="Clear cache"
            hint="Your library is untouched"
            onPress={() => {
              cacheClear();
              toast.show('Cache cleared');
            }}
          />
          <Row
            icon="info"
            label="About"
            hint="Version and credits"
            onPress={() => router.push('/settings/about')}
          />
        </Section>
        </Stagger>
      </ScrollView>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
