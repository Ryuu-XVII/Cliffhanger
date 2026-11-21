import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  isAppleAvailable,
  isGoogleConfigured,
  resetPassword,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '@/data/auth';
import { supabase, supabaseConfigured } from '@/data/supabase';
import { toast } from '@/stores/toastStore';
import { hairline, radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Input } from '@/ui/Input';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/**
 * §5 sign-in. Apple Sign-In is offered whenever Google is, because App Store
 * guideline 4.8 makes it mandatory in that case and skipping it fails review.
 */
export default function AuthScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<'signIn' | 'signUp'>('signUp');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [appleReady, setAppleReady] = useState(false);

  useEffect(() => {
    void isAppleAvailable().then(setAppleReady);
  }, []);

  if (!supabaseConfigured) {
    return (
      <Screen>
        <View style={{ paddingTop: insets.top + spacing.xl }}>
          <EmptyState
            icon="cloud-offline-outline"
            title="Accounts are not set up yet"
            message="Add your Supabase keys to .env and restart. Until then your library works fine on this device."
            actionLabel="Back"
            onAction={() => router.back()}
          />
        </View>
      </Screen>
    );
  }

  const run = async (key: string, work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key);
    try {
      await work();

      /*
       * A successful signUp() call only means the account row now exists -
       * not that the app is signed in. With email confirmation on (true for
       * this project: verified by tripping Supabase's confirmation-email
       * rate limit), no session exists until the user taps the link Supabase
       * just mailed them. Saying "Account created" and closing the screen
       * here used to leave the app silently stuck on the guest identity with
       * nothing telling the user why - it looked like sign-up simply did
       * nothing. Checking for a real session first is what tells them apart.
       */
      if (key === 'email' && mode === 'signUp') {
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          toast.show(
            `Almost there - check ${email.trim()} and tap the confirmation link to finish.`,
            'success',
          );
          setMode('signIn');
          return;
        }
      }

      toast.success(mode === 'signUp' ? 'Account created' : 'Signed in');
      router.back();
    } catch (error) {
      toast.error(friendlyAuthError(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      {/*
        Android's manifest already sets windowSoftInputMode="adjustResize",
        but that alone still leaves the last field (and the submit button
        below it) covered on real devices - the classic RN/Android gap where
        the window resizes but nothing tells the ScrollView to actually
        scroll the focused field into the visible area. `behavior="height"`
        is the standard fix: it shrinks this view by the keyboard's height,
        same as "padding" does on iOS, which is what makes the ScrollView's
        own scrolling take over from there.
      */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + spacing.xl,
            paddingHorizontal: spacing.lg,
            paddingBottom: insets.bottom + spacing.xl,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="displayXl">{mode === 'signUp' ? 'Create account' : 'Welcome back'}</Text>
          <Text variant="bodyMd" colour="onSurfaceVariant" style={{ marginTop: spacing.sm }}>
            {mode === 'signUp'
              ? 'Everything you have logged so far comes with you.'
              : 'Sign in to sync your library across devices.'}
          </Text>

          <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
            {mode === 'signUp' ? (
              <Field
                label="Name"
                value={name}
                onChange={setName}
                autoComplete="name"
                placeholder="What should we call you?"
              />
            ) : null}

            <Field
              label="Email"
              value={email}
              onChange={setEmail}
              keyboardType="email-address"
              autoComplete="email"
              placeholder="you@example.com"
            />
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              secure
              autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
              placeholder="At least 8 characters"
            />
          </View>

          <Button
            label={mode === 'signUp' ? 'Create account' : 'Sign in'}
            fullWidth
            loading={busy === 'email'}
            style={{ marginTop: spacing.lg }}
            onPress={() =>
              void run('email', () =>
                mode === 'signUp'
                  ? signUpWithEmail(email.trim(), password, name.trim())
                  : signInWithEmail(email.trim(), password),
              )
            }
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md }}>
            <Pressable
              onPress={() => setMode(mode === 'signUp' ? 'signIn' : 'signUp')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={mode === 'signUp' ? 'Switch to sign in' : 'Switch to create account'}
            >
              <Text variant="labelLg" colour={colors.primary}>
                {mode === 'signUp' ? 'I already have an account' : 'Create an account'}
              </Text>
            </Pressable>

            {mode === 'signIn' ? (
              <Pressable
                onPress={() => {
                  // Supabase answers a blank address with a raw validation
                  // error; asking for the address first is the better prompt.
                  if (!email.trim()) {
                    toast.error('Enter your email address first, then tap this.');
                    return;
                  }
                  void resetPassword(email.trim())
                    .then(() => toast.success('Reset email sent'))
                    .catch((error) => toast.error(friendlyAuthError(error)));
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Reset password"
              >
                <Text variant="labelLg" colour="onSurfaceVariant">
                  Forgot password
                </Text>
              </Pressable>
            ) : null}
          </View>

          {isGoogleConfigured() || appleReady ? (
            <View style={{ marginTop: spacing.xl, gap: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{ flex: 1, height: 1, backgroundColor: hairline }} />
                <Text variant="mono" colour="onSurfaceVariant" uppercase>
                  or
                </Text>
                <View style={{ flex: 1, height: 1, backgroundColor: hairline }} />
              </View>

              {isGoogleConfigured() ? (
                <Button
                  label="Continue with Google"
                  variant="secondary"
                  fullWidth
                  loading={busy === 'google'}
                  onPress={() => void run('google', signInWithGoogle)}
                />
              ) : null}

              {appleReady ? (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
                  cornerRadius={radii.DEFAULT}
                  style={{ height: 48 }}
                  onPress={() => void run('apple', signInWithApple)}
                />
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Continue without an account"
            style={{ marginTop: spacing.xl, alignSelf: 'center' }}
          >
            <Text variant="mono" colour="onSurfaceVariant" uppercase>
              Keep using it as a guest
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  secure = false,
  keyboardType,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboardType?: 'email-address' | 'default';
  autoComplete?: 'email' | 'name' | 'new-password' | 'current-password';
}) {
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);

  return (
    <View>
      <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginBottom: spacing.xs }}>
        {label}
      </Text>
      <View style={{ justifyContent: 'center' }}>
        <Input
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          secureTextEntry={secure && !revealed}
          keyboardType={keyboardType ?? 'default'}
          autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
          autoComplete={autoComplete}
          autoCorrect={false}
          accessibilityLabel={label}
          style={{
            // minHeight, not height: at the largest OS font size a line of body
            // text is taller than this box, and a fixed height clips it.
            minHeight: 52,
            paddingVertical: spacing.xs,
            paddingHorizontal: spacing.md,
            paddingRight: secure ? spacing.xl + spacing.md : spacing.md,
            borderRadius: radii.DEFAULT,
            backgroundColor: colors.surfaceContainerLow,
            borderWidth: 1,
            borderColor: hairline,
          }}
        />
        {secure ? (
          <Pressable
            onPress={() => setRevealed((previous) => !previous)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={{ position: 'absolute', right: spacing.md }}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Auth provider error codes are not user-facing copy. Translate them (§10).
 *
 * These are Supabase's `AuthError.code` values. The list used to be Firebase's
 * (`auth/invalid-email` and friends), left over from the earlier backend, so
 * not one case could ever match and every failure fell through to the raw
 * upstream string - which is exactly what this function exists to prevent.
 */
function friendlyAuthError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  switch (code) {
    case 'validation_failed':
    case 'email_address_invalid':
      return 'That email address does not look right.';
    case 'user_already_exists':
    case 'email_exists':
      return 'That email already has an account. Sign in instead.';
    case 'weak_password':
      return 'Use a longer password - at least 8 characters.';
    case 'invalid_credentials':
      return 'Wrong email or password.';
    case 'email_not_confirmed':
      return 'Check your inbox and tap the confirmation link first.';
    case 'user_not_found':
      return 'No account with that email.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Wait a minute and try again.';
    case 'same_password':
      return 'That is already your password. Pick a different one.';
    default:
      return error instanceof Error ? error.message : 'That did not work.';
  }
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
