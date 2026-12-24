import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import {
  cancelAll,
  checkPermission,
  registerPushToken,
  scheduledCount,
  syncAiringNotifications,
} from '@/features/notifications/notifications';
import { Stagger } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { useAuthStore } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';
import { spacing } from '@/theme/tokens';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { ScreenHeader } from '@/ui/Header';
import { ToggleRow } from '@/ui/Row';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';

const TIME_INPUT = {
  placeholder: 'HH:MM',
  keyboardType: 'numbers-and-punctuation',
  maxLength: 5,
} as const;

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * F-13 controls. Defaults follow §15: on for Watching, off for Planning, with
 * quiet hours available so a 3am JST broadcast does not wake anyone up.
 */

type QuietWindow = { start: string; end: string } | null;

const QUIET_PRESETS: Array<{ label: string; value: QuietWindow }> = [
  { label: 'Off', value: null },
  { label: '22:00 to 07:00', value: { start: '22:00', end: '07:00' } },
  { label: '23:00 to 08:00', value: { start: '23:00', end: '08:00' } },
  { label: '00:00 to 06:00', value: { start: '00:00', end: '06:00' } },
];

function isSameWindow(a: QuietWindow, b: QuietWindow): boolean {
  if (a === null || b === null) return a === b;
  return a.start === b.start && a.end === b.end;
}

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const signedIn = useAuthStore((state) => Boolean(state.user));
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);

  const [granted, setGranted] = useState<boolean | null>(null);
  const [queued, setQueued] = useState(scheduledCount());
  const [working, setWorking] = useState(false);

  const matchesPreset = QUIET_PRESETS.some((preset) =>
    isSameWindow(preset.value, settings.quietHours),
  );
  const [customOpen, setCustomOpen] = useState(!matchesPreset && settings.quietHours !== null);
  const [customStart, setCustomStart] = useState(settings.quietHours?.start ?? '');
  const [customEnd, setCustomEnd] = useState(settings.quietHours?.end ?? '');

  const applyCustom = () => {
    if (!TIME_PATTERN.test(customStart) || !TIME_PATTERN.test(customEnd)) {
      toast.error('Use 24-hour HH:MM, like 22:30');
      return;
    }
    update({ quietHours: { start: customStart, end: customEnd } });
    toast.success('Quiet hours updated');
  };

  useEffect(() => {
    void checkPermission().then(setGranted);
  }, []);

  const resync = useCallback(async () => {
    setWorking(true);
    try {
      const count = await syncAiringNotifications();
      setQueued(scheduledCount());
      toast.success(count > 0 ? `${count} alerts scheduled` : 'Nothing to schedule right now');
    } catch {
      toast.error('Could not reach the airing schedule. Try again when you are online.');
    } finally {
      setWorking(false);
    }
  }, []);

  const enableNotifications = useCallback(async () => {
    await registerPushToken();
    const allowed = await checkPermission();
    if (!allowed) {
      update({ notificationsEnabled: false });
      setGranted(false);
      toast.error('Notifications are blocked. Enable them in device settings first.');
      return;
    }
    await resync();
  }, [resync, update]);

  const updateDailyPush = async (value: boolean) => {
    if (!value) {
      update({ dailyRecommendationPush: false });
      return;
    }
    if (!signedIn) {
      router.push('/auth');
      return;
    }
    const token = await registerPushToken();
    const allowed = await checkPermission();
    setGranted(allowed);
    if (!token) {
      toast.error(allowed ? 'Could not register this device. Try again when you are online.'
        : 'Enable notifications in your device settings first.');
      return;
    }
    update({ dailyRecommendationPush: true });
  };

  return (
    <Screen>
      <ScreenHeader title="Notifications" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl * 2 }}>
        <Stagger>
        {granted === false ? (
          <Banner
            icon="bell"
            message="Alerts are blocked. Allow them for Cliffhanger in your device settings, then come back."
          />
        ) : null}

        <Section title="Airing alerts" first>
          <ToggleRow
            label="Tell me when an episode airs"
            hint="Covers everything in Watching unless you turn a title off."
            value={settings.notificationsEnabled}
            onChange={(value) => {
              // Without a default of "on", nothing being watched would be covered.
              update(value ? { notificationsEnabled: true, notifyOnAiringDefault: true } : { notificationsEnabled: false });
              if (value) {
                void enableNotifications();
              } else {
                void cancelAll();
                setQueued(0);
              }
            }}
          />
          <ToggleRow
            label="On for new titles"
            hint="Planning stays silent either way."
            value={settings.notifyOnAiringDefault}
            onChange={(value) => update({ notifyOnAiringDefault: value })}
          />
        </Section>

        <Section title="Recommendations">
          <ToggleRow
            label="Daily picks"
            hint={signedIn ? 'One alert when your five picks are ready.' : 'Sign in to get an alert for your picks.'}
            value={signedIn && settings.dailyRecommendationPush}
            onChange={(value) => { void updateDailyPush(value); }}
          />
        </Section>

        <Section title="Quiet hours" hint="No push alerts arrive in this window.">
          <ChipGroup>
            {QUIET_PRESETS.map((preset) => (
              <Chip
                key={preset.label}
                label={preset.label}
                selected={!customOpen && isSameWindow(preset.value, settings.quietHours)}
                onPress={() => {
                  setCustomOpen(false);
                  update({ quietHours: preset.value });
                }}
              />
            ))}
            <Chip label="Custom" selected={customOpen} onPress={() => setCustomOpen(true)} />
          </ChipGroup>

          {customOpen ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
              <Field label="From" value={customStart} onChangeText={setCustomStart} {...TIME_INPUT} style={{ flex: 1 }} />
              <Field label="To" value={customEnd} onChangeText={setCustomEnd} {...TIME_INPUT} style={{ flex: 1 }} />
              <Button label="Set" variant="secondary" onPress={applyCustom} />
            </View>
          ) : null}
        </Section>

        <Section title="On this device">
          <Text variant="body">
            {queued === 0
              ? 'No alerts queued.'
              : `${queued} ${queued === 1 ? 'alert' : 'alerts'} queued for the next seven days.`}
          </Text>
          <Text variant="small" colour="onSurfaceVariant">
            These fire even when you’re offline. Later episodes arrive as push alerts.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 6 }}>
            <Button
              label="Refresh schedule"
              variant="secondary"
              loading={working}
              onPress={() => void resync()}
              style={{ flex: 1 }}
            />
            <Button
              label="Clear alerts"
              variant="secondary"
              onPress={() => {
                void cancelAll();
                setQueued(0);
                toast.show('Alerts cleared');
              }}
              style={{ flex: 1 }}
            />
          </View>
        </Section>
        </Stagger>
      </ScrollView>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
