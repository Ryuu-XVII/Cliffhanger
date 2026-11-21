import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { checkPermission, registerPushToken, syncAiringNotifications } from '@/features/notifications/notifications';
import { markOnboarded } from '@/features/onboarding/state';
import { MotionReveal } from '@/motion/MotionReveal';
import { useReducedMotion } from '@/motion/useReducedMotion';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import type { TitleLanguage } from '@/data/models';

/**
 * F-12: at most three screens, skippable from the first frame, and it never
 * asks for an account. The only thing it collects is the title language, and
 * only because getting that wrong is visible on every screen afterwards (§4.6).
 */

const PAGES = [
  {
    icon: null,
    title: 'One tap logs an episode',
    body: 'Your current shows sit on the home screen. Tap the plus. That is the whole ritual.',
  },
  {
    icon: 'notifications' as const,
    title: 'Know when the next one drops',
    body: 'Countdowns for everything you are watching, and an alert the moment an episode airs.',
  },
  {
    icon: 'language' as const,
    title: 'Titles, your way',
    body: 'Pick how titles read. You can change this any time in settings.',
  },
];

const NOTIFICATIONS_PAGE = 1;
const TITLE_LANGUAGE_PAGE = 2;

const TITLE_LANGUAGE_OPTIONS: Array<[TitleLanguage, string]> = [
  ['romaji', 'Romaji'],
  ['english', 'English'],
  ['native', 'Native'],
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
      void syncAiringNotifications();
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
      <LinearGradient
        colors={['rgba(255,74,36,0.28)', 'rgba(14,13,11,0)']}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 420 }}
      />

      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.gutter, alignItems: 'flex-end' }}>
        <Pressable onPress={finish} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip onboarding">
          <Text variant="mono" colour="onSurfaceVariant" uppercase>
            Skip
          </Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          setPage(Math.round(event.nativeEvent.contentOffset.x / width))
        }
        style={{ flex: 1 }}
      >
        {PAGES.map((item, index) => (
          <MotionReveal
            key={item.title}
            active={index === page}
            style={{ width, paddingHorizontal: spacing.lg, justifyContent: 'center' }}
          >
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surfaceContainerLow,
                borderWidth: 1,
                borderColor: colors.surfaceContainerHighest,
                marginBottom: spacing.lg,
              }}
            >
              {item.icon ? (
                <Ionicons name={item.icon} size={32} color={colors.primary} />
              ) : (
                <Image
                  source={require('../assets/splash-icon.png')}
                  style={{ width: 70, height: 70 }}
                  contentFit="contain"
                  accessible={false}
                />
              )}
            </View>

            <Text variant="displayXl" style={{ marginBottom: spacing.md }}>
              {item.title}
            </Text>
            <Text variant="bodyLg" colour="onSurfaceVariant" style={{ maxWidth: 340 }}>
              {item.body}
            </Text>

            {index === NOTIFICATIONS_PAGE ? (
              notifChoice ? (
                <Text
                  variant="labelLg"
                  colour={colors.primary}
                  style={{ marginTop: spacing.xl }}
                >
                  {notifChoice === 'enabled'
                    ? 'Notifications on. Change this any time in settings.'
                    : 'Off for now. Turn these on any time in settings.'}
                </Text>
              ) : (
                <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl }}>
                  <Button
                    label="Enable notifications"
                    loading={notifBusy}
                    onPress={() => void enableNotifications()}
                  />
                  <Button label="Not now" variant="secondary" onPress={declineNotifications} />
                </View>
              )
            ) : null}

            {index === TITLE_LANGUAGE_PAGE ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl }}>
                {TITLE_LANGUAGE_OPTIONS.map(([value, label]) => (
                  <Chip
                    key={value}
                    label={label}
                    selected={titleLanguage === value}
                    onPress={() => update({ titleLanguage: value })}
                  />
                ))}
              </View>
            ) : null}
          </MotionReveal>
        ))}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
          gap: spacing.lg,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
          {PAGES.map((item, index) => (
            <View
              key={item.title}
              style={{
                flex: 1,
                maxWidth: 48,
                height: 4,
                borderRadius: 2,
                backgroundColor: index <= page ? colors.onSurface : 'rgba(241,233,218,0.22)',
              }}
            />
          ))}
        </View>

        <Button
          label={page >= PAGES.length - 1 ? 'Start tracking' : 'Next'}
          onPress={next}
          fullWidth
          large
        />
      </View>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
