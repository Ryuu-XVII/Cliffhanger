import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { getViewer, setAniListToken } from '@/api/anilist';
import {
  clearAniListToken,
  deleteAccount,
  hasStoredAniListToken,
  isAniListConfigured,
  linkAniList,
  signOutUser,
  updateDisplayName,
  updateEmail,
  updatePassword,
} from '@/data/auth';
import { supabaseConfigured } from '@/data/supabase';
import { clearDeviceData, localStore } from '@/data/localStore';
import { clearQueue } from '@/data/syncQueue';
import { clearDeviceInboxCache } from '@/features/notifications/inboxStorage';
import { Stagger } from '@/motion';
import { useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { spacing } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { ScreenHeader } from '@/ui/Header';
import { Row } from '@/ui/Row';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';

/**
 * §5 account management, including the self-service deletion that both stores
 * and POPIA/GDPR require. Deletion removes the stored user data first, then the
 * auth record - the reverse order would orphan the data.
 */
export default function AccountSettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const user = useAuthStore((state) => state.user);
  const isAnonymous = useAuthStore((state) => state.isAnonymous);
  const linked = useAuthStore((state) => state.linked);
  const setLinked = useAuthStore((state) => state.setLinked);
  const uid = useAuthStore((state) => state.uid);

  const clearSession = useLibraryStore((state) => state.clearSession);
  const startFresh = useAuthStore((state) => state.startFresh);
  const resetSettings = useSettingsStore((state) => state.reset);

  const { recover } = useLocalSearchParams<{ recover?: string }>();
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<'name' | 'password' | 'email' | null>(null);

  /*
   * Arriving from a password-recovery link (see data/authLinking.ts). The link
   * signs the user in but the thing they actually came to do is set a new
   * password, so open that form for them rather than leaving them to find it.
   */
  useEffect(() => {
    if (recover === '1') setExpanded('password');
  }, [recover]);

  /*
   * The linked-account state and the stored token can drift apart - a token
   * rejected by AniList, or a write that failed halfway. When they do, the row
   * below offered "connect" while a dead token was still on the device, and
   * there was no way to clear it from inside the app at all. Asking storage
   * directly means the disconnect is always reachable when there is something
   * to disconnect.
   */
  const [storedToken, setStoredToken] = useState(false);
  useEffect(() => {
    void hasStoredAniListToken().then(setStoredToken);
  }, [linked.anilist]);

  const connected = linked.anilist !== null || storedToken;

  const link = async () => {
    if (!isAniListConfigured()) {
      toast.error('Set EXPO_PUBLIC_ANILIST_CLIENT_ID to enable AniList linking');
      return;
    }
    setBusy(true);
    try {
      const token = await linkAniList();
      setAniListToken(token);
      const viewer = await getViewer();
      setLinked({ anilist: { userId: viewer.id, userName: viewer.name, linkedAt: Date.now() } });
      toast.success(`Linked as ${viewer.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Linking failed');
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    // clearAniListToken forgets both the stored copy and the one the API client
    // holds in memory; setAniListToken here is belt and braces.
    await clearAniListToken();
    setAniListToken(null);
    setLinked({ anilist: null });
    setStoredToken(false);
    toast.show('AniList disconnected');
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete your account?',
      'This erases your library, settings and account for good. Export your data first if you want to keep it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void runDelete(),
        },
      ],
    );
  };

  const runDelete = async () => {
    if (!uid) return;
    setBusy(true);
    try {
      /*
       * Remote first, then local. `deleteAccount` calls the same
       * `delete_my_account` RPC that erases the stored rows by cascade and then
       * signs out, so calling `deleteAllUserData` beforehand only ran the
       * identical statement twice.
       *
       * A guest has no account at all, so the RPC would fail with "not
       * authenticated" and show a scary "sign in again, then delete" toast to
       * someone who had in fact just successfully deleted everything they had.
       */
      if (supabaseConfigured && !isAnonymous) {
        await deleteAccount();
      }

      localStore.clear(uid);
      clearQueue(uid);
      await queryClient.cancelQueries({ queryKey: ['recommendations'] });
      queryClient.removeQueries({ queryKey: ['recommendations'] });
      // Search history, saved searches and the crash queue are not namespaced
      // by uid, so erasure has to reach them explicitly.
      clearDeviceData();
      clearDeviceInboxCache();
      clearSession();
      resetSettings();
      await clearAniListToken();
      setAniListToken(null);
      // Without a library to write to, everything logged from here until the next
      // launch would be lost.
      startFresh();

      toast.success(isAnonymous ? 'Your data has been deleted' : 'Account deleted');
      router.replace('/(tabs)');
    } catch (error) {
      toast.error(
        error instanceof Error
          ? `${error.message} Your local data is untouched - try again.`
          : 'Deletion failed',
      );
    } finally {
      setBusy(false);
    }
  };

  function storageLabel(): string {
    if (!supabaseConfigured) return 'Supabase is not configured, so everything stays on this device.';
    if (isAnonymous) return 'Your library lives on this device only.';
    return 'Your library syncs across your devices.';
  }

  function anilistHint(): string {
    if (linked.anilist) {
      return `Linked as ${linked.anilist.userName}. Your edits sync to AniList automatically.`;
    }
    if (storedToken) {
      return 'This device still holds an AniList token. Disconnect to clear it.';
    }
    if (isAniListConfigured()) return 'Two-way sync with your real AniList list';
    return 'Not configured in this build';
  }

  return (
    <Screen>
      <ScreenHeader title="Account" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl * 2 }}>
        <Stagger>
        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 4, gap: 4 }}>
          <Text variant="section">
            {isAnonymous ? 'You’re using a guest library' : (user?.email ?? user?.user_metadata?.display_name ?? 'Signed in')}
          </Text>
          <Text variant="small" colour="onSurfaceVariant">{storageLabel()}</Text>

          {isAnonymous ? (
            <Button
              label="Create account or sign in"
              onPress={() => router.push('/auth')}
              fullWidth
              style={{ marginTop: 14 }}
            />
          ) : (
            <Button
              label="Sign out"
              variant="secondary"
              fullWidth
              style={{ marginTop: 14 }}
              onPress={() =>
                void signOutUser()
                  .then(() => toast.show('Signed out'))
                  .catch((error) => toast.error(error instanceof Error ? error.message : 'Could not sign out'))
              }
            />
          )}
        </View>

        {!isAnonymous && supabaseConfigured ? (
          <Section gap={2} title="Security">
            <Row
              icon="user"
              label="Change display name"
              hint="Shown on your profile"
              onPress={() => setExpanded(expanded === 'name' ? null : 'name')}
            />
            {expanded === 'name' ? (
              <CredentialForm
                key="name"
                busy={busy}
                setBusy={setBusy}
                fieldLabel="Display name"
                placeholder="What should we call you?"
                submitLabel="Save name"
                onSubmit={async (value) => {
                  await updateDisplayName(value.trim());
                  toast.success('Name updated');
                  setExpanded(null);
                }}
              />
            ) : null}

            <Row
              icon="key"
              label="Change password"
              hint="The password you sign in with"
              onPress={() => setExpanded(expanded === 'password' ? null : 'password')}
            />
            {expanded === 'password' ? (
              <CredentialForm
                key="password"
                busy={busy}
                setBusy={setBusy}
                fieldLabel="New password"
                secure
                placeholder="At least 8 characters"
                submitLabel="Update password"
                onSubmit={async (value) => {
                  await updatePassword(value);
                  toast.success('Password updated');
                  setExpanded(null);
                }}
              />
            ) : null}

            <Row
              icon="mail"
              label="Change email"
              hint="We’ll send a link to the new address"
              onPress={() => setExpanded(expanded === 'email' ? null : 'email')}
            />
            {expanded === 'email' ? (
              <CredentialForm
                key="email"
                busy={busy}
                setBusy={setBusy}
                fieldLabel="New email"
                keyboardType="email-address"
                placeholder="you@example.com"
                submitLabel="Send confirmation link"
                onSubmit={async (value) => {
                  await updateEmail(value.trim());
                  toast.success(`Check ${value.trim()} to confirm the change`);
                  setExpanded(null);
                }}
              />
            ) : null}
          </Section>
        ) : null}

        <Section gap={2} title="Linked services">
          <Row
            icon="link"
            label="AniList"
            hint={anilistHint()}
            onPress={connected ? () => void unlink() : () => void link()}
          />
          <Row
            icon="cloud"
            label="MyAnimeList"
            hint="Scores only, read from Jikan"
          />
        </Section>

        <Section gap={2} title="Your data">
          <Row
            icon="swap"
            label="Export your library"
            hint="JSON or MAL-compatible XML"
            onPress={() => router.push('/settings/data')}
          />
          <Row
            icon="shield"
            label="Privacy policy"
            hint="What we store, and what we never collect"
            onPress={() => router.push('/settings/privacy')}
          />
          <Row
            icon="trash"
            label="Delete account and data"
            hint="Permanent. Nothing is kept."
            destructive
            onPress={busy ? undefined : confirmDelete}
          />
        </Section>

        <Text
          variant="small"
          colour="onSurfaceVariant"
          style={{ paddingHorizontal: spacing.gutter, marginTop: spacing.lg }}
        >
          Cliffhanger stores your lists, progress, scores and notes. Title metadata comes from
          AniList and is never redistributed. Deleting your account removes every document we hold
          for you.
        </Text>
        </Stagger>
      </ScrollView>
    </Screen>
  );
}

function CredentialForm({
  fieldLabel,
  placeholder,
  submitLabel,
  onSubmit,
  busy,
  setBusy,
  secure = false,
  keyboardType,
}: {
  fieldLabel: string;
  placeholder: string;
  submitLabel: string;
  onSubmit: (value: string) => Promise<void>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  secure?: boolean;
  keyboardType?: 'email-address' | 'default';
}) {
  const [value, setValue] = useState('');

  const submit = async () => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit(value);
      setValue('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10, paddingBottom: 14 }}>
      <Field
        label={fieldLabel}
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        secure={secure}
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize={secure || keyboardType === 'email-address' ? 'none' : 'sentences'}
        autoCorrect={false}
      />
      <Button label={submitLabel} onPress={() => void submit()} loading={busy} fullWidth />
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
