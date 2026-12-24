import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TitleLanguage } from '@/data/models';
import { checkPermission, registerPushToken, syncAiringNotifications } from '@/features/notifications/notifications';
import { LedgeArt, TitleArt, WeekArt } from '@/features/onboarding/art';
import { markOnboarded } from '@/features/onboarding/state';
import { MotionReveal } from '@/motion/MotionReveal';
import { useReducedMotion } from '@/motion/useReducedMotion';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Glyph } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/**
 * F-12: at most three screens, skippable from the first frame, and it never
 * asks for an account. The only thing it collects is the title language, and
 * only because getting that wrong is visible on every screen afterwards (§4.6).
 */
const PAGES = [
  {
    art: LedgeArt,
    title: 'One tap logs an episode',
    body: 'Your shows sit on Home. The next episode hangs off the edge until you watch it.',
  },
  {
    art: WeekArt,
    title: 'Know when the next one airs',
    body: 'See the week ahead on Home, and get an alert when an episode lands.',
  },
  {
    art: TitleArt,
    title: 'Titles, your way',
    body: 'Pick how titles read. You can change this in settings.',
  },
];

const NOTIFICATIONS_PAGE = 1;
const TITLE_LANGUAGE_PAGE = 2;

/** One show in each form, because the names of the forms explain nothing. */
const TITLE_LANGUAGE_OPTIONS: Array<[value: TitleLanguage, example: string, name: string]> = [
  ['english', 'Frieren: Beyond Journey’s End', 'English'],
  ['romaji', 'Sousou no Frieren', 'Romaji'],
  ['native', '葬送のフリーレン', 'Japanese'],
];

export default function Onboarding() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);

  const titleLanguage = useSettingsStore((state) => state.settings.titleLanguage);
  const update = useSettingsStore((state) => state.update);
  const [notifChoice, setNotifChoice] = useState<'enabled' | 'declined' | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);

  const enableNotifications = async () => {
    if (notifBusy) return;
    setNotifBusy(true);
    try {
      update({ notificationsEnabled: true, notifyOnAiringDefault: true });
      await registerPushToken();
      const allowed = await checkPermission();
      if (!allowed) {
        update({ notificationsEnabled: false, notifyOnAiringDefault: false });
        toast.error('Notifications are blocked. Enable them in device settings if you change your mind.');
        setNotifChoice('declined');
        return;
      }
      // Offline is fine here; the next launch schedules them.
      void syncAiringNotifications().catch(() => undefined);
      setNotifChoice('enabled');
    } finally {
      setNotifBusy(false);
    }
  };

  const declineNotifications = () => {
    update({ notificationsEnabled: false, notifyOnAiringDefault: false });
    setNotifChoice('declined');
  };

  const finish = () => {
    markOnboarded();
    router.replace('/(tabs)');
  };

  const next = () => {
    if (page >= PAGES.length - 1) {
      finish();
      return;
    }
    const target = page + 1;
    setPage(target);
    scrollRef.current?.scrollTo({ x: target * width, animated: !reducedMotion });
  };

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingTop: insets.top + 6,
          paddingHorizontal: spacing.gutter,
        }}
      >
        <Text variant="label" colour="onSurfaceVariant" style={{ flex: 1 }}>{`${page + 1} of ${PAGES.length}`}</Text>
        <Pressable onPress={finish} hitSlop={16} accessibilityRole="button" accessibilityLabel="Skip the intro">
          <Text variant="label">Skip</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
        style={{ flex: 1 }}
      >
        {PAGES.map(({ art: Art, title, body }, index) => (
          <ScrollView key={title} style={{ width }} showsVerticalScrollIndicator={false}>
            <MotionReveal active={index === page}>
              <View
                style={{ height: 300 }}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Art width={width} active={index === page} />
              </View>

              <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 10, paddingBottom: 24, gap: 12 }}>
                <Text variant="display">{title}</Text>
                <Text variant="body" colour="onSurfaceVariant">{body}</Text>

                {index === NOTIFICATIONS_PAGE ? (
                  notifChoice ? (
                    <Text variant="row" style={{ paddingTop: 10 }}>
                      {notifChoice === 'enabled'
                        ? 'Alerts are on. Change this in settings.'
                        : 'Alerts are off. Turn them on in settings.'}
                    </Text>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 10, paddingTop: 10 }}>
                      <Button
                        label="Turn on alerts"
                        variant="secondary"
                        loading={notifBusy}
                        onPress={() => void enableNotifications()}
                        style={{ flex: 1 }}
                      />
                      <Button label="Not now" variant="secondary" onPress={declineNotifications} style={{ flex: 1 }} />
                    </View>
                  )
                ) : null}

                {index === TITLE_LANGUAGE_PAGE ? (
                  <View style={{ gap: 8, paddingTop: 8 }} accessibilityRole="radiogroup">
                    {TITLE_LANGUAGE_OPTIONS.map(([value, example, languageName]) => {
                      const selected = titleLanguage === value;
                      return (
                        <Pressable
                          key={value}
                          onPress={() => update({ titleLanguage: value })}
                          accessibilityRole="radio"
                          accessibilityLabel={`${languageName}: ${example}`}
                          accessibilityState={{ selected, checked: selected }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            paddingHorizontal: 16,
                            paddingVertical: 10,
                            borderRadius: radii.lg,
                            backgroundColor: selected ? colors.primary : colors.surfaceContainerLow,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text variant="row" colour={selected ? colors.onPrimary : colors.onSurface}>{example}</Text>
                            <Text variant="small" colour={selected ? colors.onPrimary : colors.onSurfaceVariant}>
                              {languageName}
                            </Text>
                          </View>
                          {selected ? <Glyph name="check" size={20} color={colors.onPrimary} /> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </MotionReveal>
          </ScrollView>
        ))}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.gutter, paddingBottom: Math.max(insets.bottom + 12, 34) }}>
        <Button label={page >= PAGES.length - 1 ? 'Start tracking' : 'Next'} onPress={next} fullWidth />
      </View>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
