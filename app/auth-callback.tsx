import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useAuthStore } from '@/stores/authStore';
import { spacing } from '@/theme/tokens';
import { BlockLoader } from '@/fx/BlockLoader';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/**
 * Landing pad for `cliffhanger://auth-callback` - the redirect target for
 * email confirmation, password recovery, magic links, and OAuth.
 *
 * The actual session-establishing work happens in data/authLinking.ts, wired
 * up globally in the root layout, and it runs independently of which screen
 * is on top when the link lands. Before this file existed there was no
 * `auth-callback` route at all, so Expo Router had nowhere to put the
 * incoming link and fell through to +not-found - "that screen does not
 * exist" - even though the session was quietly being set up underneath it.
 * This screen exists so there is a real destination, and so the user sees
 * something happening instead of a dead end while it catches up.
 */

const CONFIRMATION_DWELL_MS = 600;
const GIVE_UP_AFTER_MS = 6000;

export default function AuthCallbackScreen() {
  const router = useRouter();
  const isAnonymous = useAuthStore((state) => state.isAnonymous);
  const ready = useAuthStore((state) => state.ready);
  const [timedOut, setTimedOut] = useState(false);

  const signedIn = ready && !isAnonymous;
  // A password reset opens its form over this screen. Moving on from underneath
  // would replace that form, so wait until this is what is showing.
  const focused = useIsFocused();

  useEffect(() => {
    if (!signedIn || !focused) return;
    // Brief pause so "You're signed in" is legible instead of an instant cut.
    const timer = setTimeout(() => router.replace('/(tabs)/profile'), CONFIRMATION_DWELL_MS);
    return () => clearTimeout(timer);
  }, [signedIn, focused, router]);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), GIVE_UP_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  function renderStatus() {
    if (signedIn) {
      return (
        <>
          <Text variant="displayMd">
            You&apos;re signed in
          </Text>
          <Text variant="body" colour="onSurfaceVariant" style={{ marginTop: spacing.sm }}>
            Taking you back to the app.
          </Text>
        </>
      );
    }

    if (timedOut) {
      return (
        <>
          <Text variant="displayMd">
            That link didn&apos;t work
          </Text>
          <Text
            variant="body"
            colour="onSurfaceVariant"
           
            style={{ marginTop: spacing.sm, marginBottom: spacing.lg }}
          >
            It may have expired, already been used, or been requested on another device. If you have
            confirmed your email, sign in with your password.
          </Text>
          <Button label="Back to the app" onPress={() => router.replace('/(tabs)/profile')} />
        </>
      );
    }

    return (
      <>
        <BlockLoader />
        <Text variant="body" colour="onSurfaceVariant" style={{ marginTop: spacing.lg }}>
          Signing you in
        </Text>
      </>
    );
  }

  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: spacing.gutter }}>
        {renderStatus()}
      </View>
    </Screen>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
