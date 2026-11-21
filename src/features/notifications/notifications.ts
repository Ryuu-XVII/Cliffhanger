import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { getAiringSchedule } from '@/api/anilist';
import { readJson, writeJson } from '@/api/kv';
import { isActiveEntry } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { isWithinQuietHours } from '@/utils/time';
import { palette } from '@/theme/tokens';
import { supabase } from '@/data/supabase';

/**
 * F-13 airing notifications.
 *
 * §11 puts the authoritative pipeline server-side (the Supabase edge function
 * in supabase/functions/airing-notifications). This module is the device half:
 * permissions, the push token, deep linking, and a local scheduler that covers
 * the next seven days so alerts still fire while the device is offline.
 *
 * Two rules from §11 are enforced here as well as server-side:
 *   1. Never send the same episode twice - the idempotency key is
 *      anilistId + episode.
 *   2. Titles are localised with the user preference, notifications included
 *      (§4.6). A competitor ships this bug; we do not.
 *
 * The two halves overlap in time, so something has to stop a user being told
 * about the same episode twice. The device is the one that knows what it has
 * locally scheduled, so it publishes that horizon to its `devices` row and the
 * server skips anything already covered - see reportLocalScheduleHorizon.
 */

const SCHEDULED_KEY = 'notify:scheduled';
const TOKEN_KEY = 'notify:push-token';
const SCHEDULE_WINDOW_SECONDS = 7 * 24 * 3600;
/** A week of airings never fills this many pages; the cap is a runaway guard. */
const MAX_SCHEDULE_PAGES = 10;

interface ScheduledRecord {
  /** idempotency key -> expo notification id */
  [key: string]: { id: string; airingAt: number };
}

export function registerNotificationHandlers(): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync('airing', {
      name: 'New episodes',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 120, 80, 120],
      sound: 'default',
      lightColor: palette.primary,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  // §11: deep-link straight to the title detail screen.
  const responseSubscription = Notifications.addNotificationResponseReceivedListener(openFromResponse);
  void Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response) openFromResponse(response);
  });
  return () => responseSubscription.remove();
}

/*
 * Tapping a notification used to open a blank screen on a cold start.
 *
 * These handlers are registered from the root layout's effect, and that layout
 * renders a bare placeholder View - no <Stack> at all - until the fonts
 * resolve. Effects run after that first commit, so a cold-start tap called
 * router.push while no navigator was mounted: the push went nowhere, and then
 * app/index.tsx's <Redirect> replaced whatever half-built stack was left.
 *
 * So navigation is held until the app has actually reached the tab navigator,
 * which is both proof that a navigator exists and proof that the initial
 * redirect has already run and cannot clobber us.
 */
let navigationReady = false;
let pendingTitleId: number | null = null;

function pushTitle(anilistId: number): void {
  router.push({ pathname: '/title/[id]', params: { id: String(anilistId) } });
}

function openTitle(anilistId: number): void {
  if (!navigationReady) {
    pendingTitleId = anilistId;
    return;
  }
  pushTitle(anilistId);
}

function openFromResponse(response: Notifications.NotificationResponse): void {
  const data = (response.notification.request.content.data ?? {}) as {
    anilistId?: number | string;
  };
  // Local alerts carry a number, Expo push carries a string - the payload
  // survives a JSON round trip on the way through Expo's service.
  const anilistId = Number(data.anilistId);
  if (!Number.isFinite(anilistId) || anilistId <= 0) return;
  openTitle(anilistId);
}

/**
 * Called by the tab layout once it mounts. Anything a notification asked for
 * during startup is opened at that point, on top of a real navigator.
 */
export function markNavigationReady(): void {
  navigationReady = true;
  const pending = pendingTitleId;
  pendingTitleId = null;
  if (pending !== null) pushTitle(pending);
}

export async function checkPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function requestPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  if (!existing.canAskAgain) return false;

  const result = await Notifications.requestPermissionsAsync();
  return result.granted;
}

/**
 * The FCM/Expo push token, handed to the backend so the scheduled function can
 * reach this device. Failure is non-fatal: local scheduling still works.
 */
export async function registerPushToken(): Promise<string | null> {
  try {
    if (!(await requestPermission())) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    writeJson(TOKEN_KEY, token.data);
    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) {
      const { error } = await supabase.from('devices').upsert({
        user_id: userData.user.id,
        token: token.data,
        platform: Platform.OS,
        timezone_offset_minutes: -new Date().getTimezoneOffset(),
      }, { onConflict: 'user_id,token' });
      if (error) throw error;
    }
    return token.data;
  } catch {
    return null;
  }
}

function idempotencyKey(anilistId: number, episode: number): string {
  return `${anilistId}:${episode}`;
}

/**
 * Schedules local alerts for the next week of episodes belonging to titles the
 * user is actively watching. Idempotent: re-running never double-schedules.
 */
/**
 * Single-flight, and on the scheduler itself rather than only on
 * maybeSyncAiringNotifications.
 *
 * The settings screen's "Refresh schedule" button and onboarding both call this
 * directly, so they bypassed the guard one level up. Two overlapping passes
 * each read the scheduled-alert record, each scheduled the same episodes, and
 * the second write of that record orphaned the first pass's notification ids -
 * which is exactly the back-to-back duplicate pair a user sees, with no record
 * left to cancel the extra one.
 */
let schedulingPass: Promise<number> | null = null;

export function syncAiringNotifications(
  options: { requestPermission?: boolean } = {},
): Promise<number> {
  if (schedulingPass) return schedulingPass;
  schedulingPass = runScheduling(options).finally(() => {
    schedulingPass = null;
  });
  return schedulingPass;
}

async function runScheduling(options: { requestPermission?: boolean }): Promise<number> {
  const settings = useSettingsStore.getState().settings;
  if (!settings.notificationsEnabled) {
    await cancelAll();
    return 0;
  }

  const allowed = options.requestPermission === false ? await checkPermission() : await requestPermission();
  if (!allowed) {
    // Nothing is scheduled on this device, so the server must not think it is
    // covered - otherwise a user who denied the OS prompt gets neither half.
    await reportLocalScheduleHorizon(0);
    return 0;
  }

  const entries = Object.values(useLibraryStore.getState().entries).filter((entry) => {
    if (entry.mediaType !== 'ANIME') return false;
    if (!isActiveEntry(entry)) return false;
    // Per-title override wins; otherwise fall back to the global default.
    return entry.notify ?? settings.notifyOnAiringDefault;
  });

  if (entries.length === 0) {
    await cancelAll();
    return 0;
  }

  const watched = new Map(entries.map((entry) => [entry.anilistId, entry]));
  const from = Math.floor(Date.now() / 1000);
  const to = from + SCHEDULE_WINDOW_SECONDS;

  const scheduleItems = [] as Awaited<ReturnType<typeof getAiringSchedule>>['items'];
  for (let schedulePage = 1; schedulePage <= MAX_SCHEDULE_PAGES; schedulePage += 1) {
    const page = await getAiringSchedule(from, to, schedulePage);
    scheduleItems.push(...page.items);
    if (!page.hasNextPage) break;
  }
  const existing = readJson<ScheduledRecord>(SCHEDULED_KEY) ?? {};
  const next: ScheduledRecord = {};
  let scheduled = 0;

  for (const item of scheduleItems) {
    const media = item.media;
    if (!media) continue;

    const entry = watched.get(media.id);
    if (!entry) continue;

    const key = idempotencyKey(media.id, item.episode);
    const already = existing[key];

    if (already && already.airingAt === item.airingAt) {
      next[key] = already;
      continue;
    }
    if (already) {
      // The broadcast moved - cancel the stale alert before rescheduling.
      await Notifications.cancelScheduledNotificationAsync(already.id).catch(() => undefined);
    }

    const fireAt = new Date(item.airingAt * 1000);
    if (fireAt.getTime() <= Date.now()) continue;
    if (isWithinQuietHours(fireAt, settings.quietHours)) continue;

    const title = resolveTitle(entry.snapshot.title, settings.titleLanguage);
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: `Episode ${item.episode} is out.`,
        sound: 'default',
        data: { anilistId: media.id, episode: item.episode },
      },
      // channelId is a property of the *trigger*, not the content. Putting it
      // on the content silently did nothing, so every alert landed on Android's
      // default channel and none of the importance, vibration pattern or accent
      // colour configured for the 'airing' channel above was ever applied.
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        ...(Platform.OS === 'android' ? { channelId: 'airing' } : null),
      },
    });

    next[key] = { id, airingAt: item.airingAt };
    scheduled += 1;
  }

  // Anything the user stopped watching still holds a scheduled alert - drop it.
  for (const [key, record] of Object.entries(existing)) {
    if (!next[key]) {
      await Notifications.cancelScheduledNotificationAsync(record.id).catch(() => undefined);
    }
  }

  writeJson(SCHEDULED_KEY, next);
  // Everything up to `to` is now covered locally, so the server must not also
  // push it. Reported after the pass, not before, so a failed pass never claims
  // coverage it does not have.
  await reportLocalScheduleHorizon(to);
  return scheduled;
}

export async function cancelAll(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  writeJson(SCHEDULED_KEY, {});
  // Nothing is scheduled locally any more; hand delivery back to the server.
  await reportLocalScheduleHorizon(0);
}

/**
 * Tells the backend how far ahead this device has already scheduled its own
 * alerts, so the push pipeline can skip an episode the device will announce by
 * itself. Both halves are individually idempotent but they know nothing about
 * each other's receipts, so without this a user with a registered device is
 * simply told twice - which §15 names as the top uninstall risk.
 *
 * Best-effort by design: if this never lands, the worst case is the pre-existing
 * behaviour, and a device that goes quiet has its horizon age out on its own.
 */
async function reportLocalScheduleHorizon(untilSeconds: number): Promise<void> {
  try {
    const token = readJson<string>(TOKEN_KEY);
    if (!token) return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    await supabase
      .from('devices')
      .update({ local_schedule_until: untilSeconds })
      .eq('user_id', data.user.id)
      .eq('token', token);
  } catch {
    /* Offline or signed out - the server simply keeps full responsibility. */
  }
}

const REGISTERED_FOR_KEY = 'notify:registered-for';

/**
 * Makes sure the signed-in account actually owns a `devices` row for this
 * device. Registration used to happen only in onboarding, which runs before any
 * account exists (F-12 forbids asking for one), so `getUser()` returned null,
 * the row was never written, and push could never reach anyone who enabled
 * alerts the way the app leads them to. This re-runs whenever the identity or
 * the token changes and no-ops otherwise.
 */
export async function ensurePushTokenRegistered(): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;

    const token = readJson<string>(TOKEN_KEY);
    if (token && readJson<string>(REGISTERED_FOR_KEY) === `${data.user.id}:${token}`) return;

    const fresh = await registerPushToken();
    if (fresh) writeJson(REGISTERED_FOR_KEY, `${data.user.id}:${fresh}`);
  } catch {
    /* Push is an enhancement; local scheduling still covers the week. */
  }
}

/** Count of alerts currently queued on the device, for the settings screen. */
export function scheduledCount(): number {
  return Object.keys(readJson<ScheduledRecord>(SCHEDULED_KEY) ?? {}).length;
}

const LAST_RUN_KEY = 'notify:last-run';
const SIGNATURE_KEY = 'notify:signature';
const MIN_INTERVAL_MS = 60 * 60 * 1000;

/**
 * A signature of what the schedule depends on: which titles are being watched
 * and whether each one wants alerts. Adding a show has to reschedule straight
 * away; a plain app resume does not.
 */
function watchSignature(): string {
  const settings = useSettingsStore.getState().settings;
  const ids = Object.values(useLibraryStore.getState().entries)
    .filter(isActiveEntry)
    .map((entry) => `${entry.anilistId}:${entry.notify ?? 'default'}`)
    .sort()
    .join(',');

  return [
    ids,
    settings.notificationsEnabled ? 'on' : 'off',
    settings.notifyOnAiringDefault ? 'default-on' : 'default-off',
    settings.titleLanguage,
    settings.quietHours ? `${settings.quietHours.start}-${settings.quietHours.end}` : 'no-quiet',
  ].join('|');
}

/**
 * The entry point the app calls on launch and on resume. Without this, alerts
 * would only ever be scheduled by visiting the notification settings screen -
 * which no one does - and F-13 would be dead on a fresh install.
 *
 * It reschedules when the watched set or the relevant settings change, and
 * otherwise at most once an hour, which matches the airing cache tier (§4.5.2)
 * so a resume costs nothing.
 */
/**
 * Single-flight. Launch calls this directly while the library and settings
 * subscriptions call it again as the stores hydrate, and two concurrent passes
 * both read the scheduled-alert record before either writes it - which
 * double-schedules the overlap and orphans the ids it overwrote.
 */
let inFlight: Promise<number | null> | null = null;

export function maybeSyncAiringNotifications(): Promise<number | null> {
  if (inFlight) return inFlight;
  inFlight = runMaybeSync().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runMaybeSync(): Promise<number | null> {
  const settings = useSettingsStore.getState().settings;
  const signature = watchSignature();
  const previousSignature = readJson<string>(SIGNATURE_KEY);

  if (!settings.notificationsEnabled) {
    if (previousSignature !== signature) {
      await cancelAll();
      writeJson(SIGNATURE_KEY, signature);
    }
    return null;
  }

  // The account may only have arrived after onboarding registered nothing.
  void ensurePushTokenRegistered();

  const lastRun = readJson<number>(LAST_RUN_KEY) ?? 0;
  const stale = Date.now() - lastRun > MIN_INTERVAL_MS;
  if (!stale && previousSignature === signature) return null;

  try {
    const scheduled = await syncAiringNotifications({ requestPermission: false });
    writeJson(LAST_RUN_KEY, Date.now());
    writeJson(SIGNATURE_KEY, signature);
    return scheduled;
  } catch {
    // Offline, or AniList is down. The existing schedule stays as it is and
    // the next resume tries again - this must never surface as an error.
    return null;
  }
}
