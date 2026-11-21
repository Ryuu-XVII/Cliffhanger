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
  getLastNotificationResponseAsync: async () => mockLastResponse,
  getPermissionsAsync: async () => ({ granted: true }),
  requestPermissionsAsync: async () => ({ granted: true }),
  scheduleNotificationAsync: jest.fn(async () => 'notification-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'expo-token' })),
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

jest.mock('expo-constants', () => ({ expoConfig: { extra: { eas: { projectId: 'p' } } } }));
jest.mock('@/data/supabase', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: null } }) }, from: () => ({}) },
  supabaseConfigured: false,
}));
jest.mock('@/data/sync', () => ({ syncNow: jest.fn(async () => ({})) }));

jest.mock('@/api/anilist', () => ({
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
  jest.isolateModules(() => {
    notifications = require('@/features/notifications/notifications');
    settingsStore = require('@/stores/settingsStore');
    libraryStore = require('@/stores/libraryStore');
  });
  return { notifications, settingsStore, libraryStore };
}

beforeEach(() => {
  mockListeners.length = 0;
  mockNavigate.mockClear();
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
