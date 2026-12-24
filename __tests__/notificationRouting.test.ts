/**
 * Two reported bugs live here.
 *
 * 1. Tapping a notification opened a blank screen. The handlers are registered
 *    from the root layout's effect, but that layout renders a bare placeholder
 *    View until the fonts resolve - so a cold-start tap navigated with no
 *    navigator mounted at all, and app/index.tsx's redirect then replaced
 *    whatever half-built stack was left.
 * 2. Two identical notifications arriving back to back. The settings screen and
 *    onboarding call the scheduler directly, bypassing the guard that sat one
 *    level up, so two overlapping passes each scheduled the same episodes and
 *    the second write of the bookkeeping record orphaned the first pass's ids -
 *    leaving nothing able to cancel the extra alert.
 */

type Listener = (response: unknown) => void;

const mockListeners: Listener[] = [];
const mockNavigate = jest.fn();
const mockReadReceipts = jest.fn();
const mockRemoveRegistration = jest.fn();
const mockSignOut = jest.fn();
let mockLastResponse: unknown = null;
let mockScheduleCalls = 0;
let mockReleaseSchedule: (() => void) | null = null;

jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockNavigate(...args) },
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  addNotificationResponseReceivedListener: (fn: Listener) => {
    mockListeners.push(fn);
    return { remove: jest.fn() };
  },
  addNotificationReceivedListener: () => ({ remove: jest.fn() }),
  getPresentedNotificationsAsync: async () => [],
  getLastNotificationResponseAsync: async () => mockLastResponse,
  getPermissionsAsync: async () => ({ granted: true }),
  requestPermissionsAsync: async () => ({ granted: true }),
  scheduleNotificationAsync: jest.fn(async () => 'notification-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  clearLastNotificationResponse: jest.fn(),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'expo-token' })),
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

jest.mock('expo-constants', () => ({ expoConfig: { extra: { eas: { projectId: 'p' } } } }));
jest.mock('@/data/supabase', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: null } }),
      getSession: async () => ({ data: { session: { user: { id: 'owner' } } }, error: null }),
      signOut: (...args: unknown[]) => mockSignOut(...args),
    },
    from: () => ({ delete: () => ({ eq: () => ({ eq: () => ({
      abortSignal: () => mockRemoveRegistration(),
    }) }) }) }),
    rpc: (...args: unknown[]) => mockReadReceipts(...args),
  },
  supabaseConfigured: false,
}));
jest.mock('@/data/sync', () => ({ syncNow: jest.fn(async () => ({})) }));

jest.mock('@/api/anilist', () => ({
  setAniListToken: jest.fn(),
  getAiringSchedule: jest.fn(async () => {
    mockScheduleCalls += 1;
    // Hold the pass open so a second caller has something to collide with.
    await new Promise<void>((resolve) => {
      mockReleaseSchedule = resolve;
    });
    return { items: [], hasNextPage: false };
  }),
}));

function response(data: Record<string, unknown>): unknown {
  return { notification: { request: { content: { data } } } };
}

/**
 * A fresh module registry per test, because the routing state is module-level
 * by design. The stores have to be pulled from inside the same registry or they
 * are different instances from the ones the module under test is reading.
 */
function load() {
  let notifications!: typeof import('@/features/notifications/notifications');
  let settingsStore!: typeof import('@/stores/settingsStore');
  let libraryStore!: typeof import('@/stores/libraryStore');
  let inbox!: typeof import('@/features/notifications/inboxStorage');
  let storage!: typeof import('@/api/kv');
  let auth!: typeof import('@/data/auth');
  jest.isolateModules(() => {
    notifications = require('@/features/notifications/notifications');
    settingsStore = require('@/stores/settingsStore');
    libraryStore = require('@/stores/libraryStore');
    inbox = require('@/features/notifications/inboxStorage');
    storage = require('@/api/kv');
    auth = require('@/data/auth');
  });
  return { notifications, settingsStore, libraryStore, inbox, storage, auth };
}

beforeEach(() => {
  mockListeners.length = 0;
  mockNavigate.mockClear();
  mockReadReceipts.mockReset();
  mockRemoveRegistration.mockReset();
  mockSignOut.mockReset();
  mockLastResponse = null;
  mockScheduleCalls = 0;
  mockReleaseSchedule = null;
});

describe('opening a title from a notification', () => {
  it('holds a cold-start tap until a navigator exists, then opens it', async () => {
    mockLastResponse = response({ anilistId: 21, episode: 3 });
    const { notifications } = load();

    notifications.registerNotificationHandlers();
    await Promise.resolve();
    await Promise.resolve();

    // Startup: the root layout has not rendered the Stack yet.
    expect(mockNavigate).not.toHaveBeenCalled();

    notifications.markNavigationReady();
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/title/[id]', params: { id: '21' } });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('opens immediately once the app is already running', () => {
    const { notifications } = load();
    notifications.registerNotificationHandlers();
    notifications.markNavigationReady();
    mockNavigate.mockClear();

    mockListeners[0]?.(response({ anilistId: 42 }));

    expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/title/[id]', params: { id: '42' } });
  });

  it('accepts the string id that Expo push delivers as well as the local number', () => {
    const { notifications } = load();
    notifications.registerNotificationHandlers();
    notifications.markNavigationReady();
    mockNavigate.mockClear();

    // The payload survives a JSON round trip through Expo's push service, so
    // the server half sends strings where the device half sends numbers.
    mockListeners[0]?.(response({ anilistId: '105333', episode: '7' }));

    expect(mockNavigate).toHaveBeenCalledWith({
      pathname: '/title/[id]',
      params: { id: '105333' },
    });
  });

  it('ignores a payload with no usable title id rather than opening nothing', () => {
    const { notifications } = load();
    notifications.registerNotificationHandlers();
    notifications.markNavigationReady();
    mockNavigate.mockClear();

    mockListeners[0]?.(response({}));
    mockListeners[0]?.(response({ anilistId: 'not-a-number' }));
    mockListeners[0]?.(response({ anilistId: 0 }));

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('only ever opens a held tap once', async () => {
    mockLastResponse = response({ anilistId: 21 });
    const { notifications } = load();

    notifications.registerNotificationHandlers();
    await Promise.resolve();
    await Promise.resolve();

    notifications.markNavigationReady();
    notifications.markNavigationReady();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('opens the dated recommendations from a cold start', async () => {
    mockLastResponse = response({ kind: 'daily-recommendations', day: '2026-11-21', accountId: 'owner' });
    const { notifications, libraryStore } = load();
    notifications.registerNotificationHandlers();
    await Promise.resolve();
    expect(mockNavigate).not.toHaveBeenCalled();
    libraryStore.useLibraryStore.setState({ uid: 'owner' });
    notifications.markNavigationReady();
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/recommendations', params: { day: '2026-11-21' } });
  });

  it('ignores invalid dates and notifications for a different account', () => {
    const { notifications, libraryStore } = load();
    libraryStore.useLibraryStore.setState({ uid: 'owner' });
    notifications.registerNotificationHandlers();
    notifications.markNavigationReady();
    mockListeners[0]?.(response({ kind: 'daily-recommendations', day: '2026-02-30' }));
    mockListeners[0]?.(response({ kind: 'daily-recommendations', day: '2026-11-21', accountId: 'other' }));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('retries the read receipt from an OS tap until the server has archived the episode', async () => {
    const { notifications, libraryStore, inbox } = load();
    libraryStore.useLibraryStore.setState({ uid: 'owner' });
    mockReadReceipts.mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [{ anilist_id: 21, episode: 3 }], error: null });
    notifications.registerNotificationHandlers();
    notifications.markNavigationReady();
    mockListeners[0]?.(response({ anilistId: 21, episode: 3, accountId: 'owner' }));
    await Promise.resolve();

    expect(mockReadReceipts).toHaveBeenCalledWith('mark_airing_inbox_read', {
      account_id: 'owner', receipts: [{ anilist_id: 21, episode: 3, read_at: expect.any(String) }],
    });
    await inbox.syncAiringInboxReads('owner');
    await inbox.syncAiringInboxReads('owner');
    expect(mockReadReceipts).toHaveBeenCalledTimes(2);
    expect(mockReadReceipts.mock.calls[1]).toEqual(mockReadReceipts.mock.calls[0]);
  });
});

it('recovers due local alerts from the schedule when the OS tray is empty', async () => {
  const { notifications, libraryStore, storage, auth } = load();
  libraryStore.useLibraryStore.setState({ uid: 'local-owner' });
  const item = { kind: 'airing', id: 'airing:21:3', anilistId: 21, episode: 3,
    title: 'Test anime', body: 'Episode 3 is out.', time: Date.now() - 1000, read: false };
  storage.writeJson(auth.PUSH_SCHEDULE_KEY, {
    '21:3': { id: 'due', airingAt: item.time / 1000, uid: 'local-owner', item },
    '21:4': { id: 'future', uid: 'local-owner', item: { ...item, id: 'airing:21:4', time: Date.now() + 60_000 } },
    '21:5': { id: 'other', uid: 'other', item: { ...item, id: 'airing:21:5' } },
  });

  await notifications.importPresentedNotifications();
  expect(storage.readJson('notify:inbox:v1:local-owner')).toEqual([item]);
});

it('keeps the session and token when push revocation fails, then signs out after a successful retry', async () => {
  const { storage, auth } = load();
  storage.writeJson(auth.PUSH_TOKEN_KEY, 'expo-token');
  mockRemoveRegistration.mockResolvedValueOnce({ error: { message: 'Offline' } }).mockResolvedValueOnce({ error: null });
  mockSignOut.mockResolvedValue({ error: null });

  await expect(auth.signOutUser()).rejects.toThrow('Could not disconnect this device');
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(storage.readJson(auth.PUSH_TOKEN_KEY)).toBe('expo-token');

  await auth.signOutUser();
  expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(storage.readJson(auth.PUSH_TOKEN_KEY)).toBeNull();
});

describe('scheduling passes do not overlap', () => {
  it('shares one pass between concurrent callers', async () => {
    const { notifications, settingsStore, libraryStore } = load();

    settingsStore.useSettingsStore.setState({
      settings: {
        ...settingsStore.useSettingsStore.getState().settings,
        notificationsEnabled: true,
        notifyOnAiringDefault: true,
      },
    });
    libraryStore.useLibraryStore.setState({
      uid: 'local-owner',
      entries: {
        '21': {
          anilistId: 21,
          mediaType: 'ANIME',
          status: 'WATCHING',
          notify: true,
          snapshot: { title: { romaji: 'X', english: null, native: null } },
        },
      },
    } as never);

    // Two callers, as the settings screen and the launch pass would be.
    const first = notifications.syncAiringNotifications({ requestPermission: false });
    const second = notifications.syncAiringNotifications({ requestPermission: false });

    // The same promise, so the second caller cannot start a competing pass.
    expect(first).toBe(second);

    for (let tick = 0; tick < 10 && mockReleaseSchedule === null; tick += 1) {
      await Promise.resolve();
    }
    mockReleaseSchedule?.();
    await Promise.all([first, second]);

    expect(mockScheduleCalls).toBe(1);
  });
});
