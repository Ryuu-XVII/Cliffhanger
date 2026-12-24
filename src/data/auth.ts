import * as AppleAuthentication from 'expo-apple-authentication';
import * as AuthSession from 'expo-auth-session';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { setAniListToken } from '@/api/anilist';
import { kv, readJson, writeJson } from '@/api/kv';
import { supabase } from './supabase';

export const PUSH_TOKEN_KEY = 'notify:push-token';
export const PUSH_REGISTRATION_KEY = 'notify:registered-for';
export const PUSH_SCHEDULE_KEY = 'notify:scheduled';

let pushRegistration: Promise<void> = Promise.resolve();
let signingOut = false;

export function isSigningOut(): boolean { return signingOut; }

export function savePushRegistration(token: string): Promise<void> {
  if (signingOut) return Promise.reject(new Error('Sign-out is in progress.'));
  const registration = pushRegistration.then(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const uid = data.session?.user.id;
    if (!uid) return;

    const previous = readJson<string>(PUSH_TOKEN_KEY);
    if (previous && previous !== token) await removePushRegistration(uid, previous);
    const offset = new Date().getTimezoneOffset();
    // Keep the token even if the response is lost. Sign-out can still revoke it.
    writeJson(PUSH_TOKEN_KEY, token);
    const { error: registrationError } = await supabase.from('devices').upsert({
      user_id: uid,
      token,
      platform: Platform.OS,
      timezone_offset_minutes: -offset,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,token' });
    if (registrationError) throw registrationError;
    writeJson(PUSH_REGISTRATION_KEY, { key: `${uid}:${token}:${offset}`, time: Date.now() });
  });
  pushRegistration = registration.catch(() => undefined);
  return registration;
}

async function removePushRegistration(uid: string, token: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const { error } = await supabase.from('devices').delete().eq('user_id', uid).eq('token', token)
      .abortSignal(controller.signal);
    if (error) throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lazy rather than a module-level constant: computing it eagerly at import
 * time reaches into the Expo manifest, which does not exist in the Jest
 * environment and would break every test that merely imports this module.
 */
function authCallbackUrl(): string {
  return AuthSession.makeRedirectUri({ scheme: 'cliffhanger', path: 'auth-callback' });
}

/**
 * The project has "Confirm email" on (verified empirically: signUp trips
 * Supabase's send-rate-limit, which only fires when it actually attempts to
 * mail a confirmation link), so `data.session` here is null - no session
 * exists until the user taps that link. `emailRedirectTo` sends it back into
 * the app itself rather than Supabase's default web Site URL, and
 * `initAuthLinking` (wired up in the root layout, see data/authLinking.ts) is
 * what actually catches it and turns it into a session via `applyAuthUrl`
 * below. Without both halves, "create account" looks like it silently does
 * nothing - the account exists, unconfirmed, and the app has no session to
 * show for it.
 */
export async function signUpWithEmail(email: string, password: string, displayName: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName }, emailRedirectTo: authCallbackUrl() },
  });
  if (error) throw error;
  return data.user!;
}
export async function signInWithEmail(email: string, password: string) { const { data, error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error; return data.user!; }
export async function resetPassword(email: string) { const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authCallbackUrl() }); if (error) throw error; }
export async function signOutUser() {
  if (signingOut) throw new Error('Sign-out is in progress.');
  signingOut = true;
  try {
    await pushRegistration;
    const token = readJson<string>(PUSH_TOKEN_KEY);
    if (token) {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (data.session) await removePushRegistration(data.session.user.id, token);
        kv().delete(PUSH_TOKEN_KEY);
        kv().delete(PUSH_REGISTRATION_KEY);
      } catch {
        throw new Error('Could not disconnect this device from push notifications. Check your connection and try signing out again.');
      }
    }
    if (Platform.OS === 'android' || Platform.OS === 'ios') {
      await Promise.all([Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync()]);
      Notifications.clearLastNotificationResponse();
      kv().delete(PUSH_SCHEDULE_KEY);
    }
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    await clearAniListToken();
  } finally {
    signingOut = false;
  }
}
export function isGoogleConfigured() { return Boolean(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? process.env.VITE_GOOGLE_CLIENT_ID); }
export async function signInWithGoogle() { const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: authCallbackUrl(), skipBrowserRedirect: true } }); if (error || !data.url) throw error ?? new Error('Google sign-in failed'); await finishOAuth(data.url); return (await supabase.auth.getUser()).data.user!; }
export async function isAppleAvailable() { return Platform.OS === 'ios' && AppleAuthentication.isAvailableAsync(); }
export async function signInWithApple() { const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: authCallbackUrl(), skipBrowserRedirect: true } }); if (error || !data.url) throw error ?? new Error('Apple sign-in failed'); await finishOAuth(data.url); return (await supabase.auth.getUser()).data.user!; }

const ANILIST_CLIENT_ID = process.env.EXPO_PUBLIC_ANILIST_CLIENT_ID ?? '';
const ANILIST_TOKEN_KEY = 'anilist.access_token';
const ANILIST_EXPIRY_KEY = 'anilist.expires_at';
export function isAniListConfigured() { return ANILIST_CLIENT_ID.length > 0; }
export async function linkAniList(): Promise<string> {
  if (!isAniListConfigured()) throw new Error('AniList linking is not configured');
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'cliffhanger', path: 'anilist-auth' });
  const authUrl = `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(ANILIST_CLIENT_ID)}&response_type=token`;
  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (result.type !== 'success') throw new Error('AniList linking was cancelled');
  const params = new URLSearchParams(result.url.split('#')[1] ?? '');
  const token = params.get('access_token');
  const expiresIn = Number(params.get('expires_in') ?? '0');
  if (!token) throw new Error('AniList did not return a token');
  await SecureStore.setItemAsync(ANILIST_TOKEN_KEY, token);
  if (expiresIn > 0) await SecureStore.setItemAsync(ANILIST_EXPIRY_KEY, String(Date.now() + expiresIn * 1000));
  return token;
}

/**
 * True when an auth link is a password-recovery link rather than a plain
 * sign-in. Both establish a session, but recovery is only half a flow: without
 * this the user taps "reset my password", lands signed in, and is never asked
 * to set a new one - so the thing they came to do silently never happens.
 */
export function isRecoveryUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    return parsed.searchParams.get('type') === 'recovery' || hash.get('type') === 'recovery';
  } catch {
    return false;
  }
}

/**
 * Turns a `cliffhanger://auth-callback` URL into an active Supabase session,
 * whichever of Supabase's two link shapes it carries: a PKCE `?code=`
 * (Google/Apple OAuth) or an implicit `#access_token=`/`refresh_token=`
 * (email confirmation, password recovery, magic links). Returns false for a
 * URL that carries neither, so a caller watching every incoming deep link -
 * not just ones from a browser session it opened itself - can ignore
 * anything unrelated to auth instead of surfacing a confusing error.
 */
export async function applyAuthUrl(url: string): Promise<boolean> {
  const parsed = new URL(url);
  const code = parsed.searchParams.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return true;
  }
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (!accessToken || !refreshToken) return false;
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
  return true;
}

async function finishOAuth(url: string): Promise<void> {
  const result = await WebBrowser.openAuthSessionAsync(url, authCallbackUrl());
  if (result.type !== 'success') throw new Error('Sign-in was cancelled');
  const applied = await applyAuthUrl(result.url);
  if (!applied) throw new Error('Sign-in returned no session');
}
export async function readAniListToken() { try { const token = await SecureStore.getItemAsync(ANILIST_TOKEN_KEY); const expiry = await SecureStore.getItemAsync(ANILIST_EXPIRY_KEY); if (expiry && Number(expiry) < Date.now()) { await clearAniListToken(); return null; } return token; } catch { return null; } }
/**
 * Forgets the linked AniList account completely.
 *
 * There are two copies of the token: the one in secure storage and the one the
 * API client holds in memory. This used to erase only the first, so signing out
 * left the client still sending a dead token on every request - which is why
 * signing out and back in did not clear the "session expired" state. Clearing
 * one without the other is not a thing a caller should be able to do, so both
 * happen here.
 */
export async function clearAniListToken() {
  setAniListToken(null);
  await SecureStore.deleteItemAsync(ANILIST_TOKEN_KEY).catch(() => undefined);
  await SecureStore.deleteItemAsync(ANILIST_EXPIRY_KEY).catch(() => undefined);
}

/** True when this device still holds a token, whatever the linked state says. */
export async function hasStoredAniListToken(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(ANILIST_TOKEN_KEY)) !== null;
  } catch {
    return false;
  }
}
/** Takes no argument: the function deletes whoever the JWT says is calling. */
export async function deleteAccount() { const { error } = await supabase.rpc('delete_my_account'); if (error) throw error; await supabase.auth.signOut(); }

/**
 * Rotating credentials in place (as opposed to deleting the account) needs a
 * currently valid session - Supabase's updateUser call is authenticated by
 * whatever session cookie/token this client already holds.
 */
export async function updatePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/**
 * Changing the email also requires the standard confirm-by-link step (same
 * as sign-up), so the new address only takes effect once the user taps the
 * link Supabase mails to it - `applyAuthUrl` via `auth-callback` handles that
 * the same way it already does for sign-up confirmation.
 */
export async function updateEmail(newEmail: string) {
  const { error } = await supabase.auth.updateUser(
    { email: newEmail },
    { emailRedirectTo: authCallbackUrl() },
  );
  if (error) throw error;
}

/**
 * Unlike email/password, a display name change takes effect immediately -
 * `useAuthStore`'s `onAuthStateChange` listener picks up the updated user
 * object (Supabase fires `USER_UPDATED`) without any extra plumbing here.
 */
export async function updateDisplayName(name: string) {
  const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
  if (error) throw error;
}
