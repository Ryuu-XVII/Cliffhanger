import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';

import { setAniListToken, setAniListTokenRejectedHandler } from '@/api/anilist';
import { readJson, writeJson } from '@/api/kv';
import { clearAniListToken, readAniListToken } from '@/data/auth';
import { storedUser, supabase, supabaseConfigured } from '@/data/supabase';
import { toast } from '@/stores/toastStore';
import { isGuestUid, localStore } from '@/data/localStore';
import type { LinkedAccounts } from '@/data/models';
import { useLibraryStore } from './libraryStore';
import { useSettingsStore } from './settingsStore';

/**
 * Owns the session. The app never blocks on this: an unconfigured or offline
 * Supabase still yields a usable local uid so the library works (F-10, §12).
 */

const LOCAL_UID_KEY = 'auth:local-uid';
const LINKED_KEY = 'auth:linked';
const UPGRADE_PROMPT_KEY = 'auth:upgrade-prompt-shown';

/** §5 - prompt to upgrade after a meaningful action, never on first launch. */
export const UPGRADE_PROMPT_THRESHOLD = 10;

interface AuthState {
  ready: boolean;
  user: User | null;
  /** Always set once ready: the Supabase uid, or a stable device-local id. */
  uid: string | null;
  isAnonymous: boolean;
  linked: LinkedAccounts;
  upgradePromptShown: boolean;

  initialise: () => () => void;
  setLinked: (patch: Partial<LinkedAccounts>) => void;
  markUpgradePromptShown: () => void;
  shouldPromptUpgrade: (entryCount: number) => boolean;
  /** After everything on the device is erased: a new, empty guest library. */
  startFresh: () => void;
}

function localUid(): string {
  const existing = readJson<string>(LOCAL_UID_KEY);
  if (existing) return existing;
  const generated = `local-${Math.random().toString(36).slice(2, 12)}`;
  writeJson(LOCAL_UID_KEY, generated);
  return generated;
}

function readLinked(): LinkedAccounts {
  return readJson<LinkedAccounts>(LINKED_KEY) ?? { anilist: null, mal: null };
}

/** The name shown in headers and the profile screen - never call this before `ready`. */
export function displayName(state: Pick<AuthState, 'user' | 'isAnonymous'>): string {
  return state.user?.user_metadata?.display_name ?? (state.isAnonymous ? 'Guest' : (state.user?.email ?? 'You'));
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ready: false,
  user: null,
  uid: null,
  isAnonymous: true,
  linked: readLinked(),
  upgradePromptShown: readJson<boolean>(UPGRADE_PROMPT_KEY) ?? false,

  initialise: () => {
    // Restore the AniList token before any query runs so authenticated reads
    // respect the account preferences from the first request onward.
    void readAniListToken().then((token) => setAniListToken(token));

    /*
     * AniList can revoke a token at any time, and the app finds out only when a
     * request comes back 401. The API client drops it and retries the call
     * anonymously so nothing breaks; this is the other half - erase it from
     * storage so it is not restored on the next launch, drop the linked
     * identity, and say so once rather than leaving a stale "Linked as ..." in
     * Settings that no longer means anything.
     */
    setAniListTokenRejectedHandler(() => {
      // Erase it unconditionally. Gating this on the linked state left a dead
      // token in secure storage whenever the two had drifted apart, and it was
      // then restored on the next launch to be rejected all over again.
      void clearAniListToken();

      // Only say something if there was an identity to lose. A drifted token
      // with no linked account is bookkeeping, not news.
      if (get().linked.anilist === null) return;
      const linked: LinkedAccounts = { ...get().linked, anilist: null };
      writeJson(LINKED_KEY, linked);
      set({ linked });
      toast.error('Your AniList link expired. Reconnect it in Account settings.');
    });

    if (!supabaseConfigured) {
      const uid = localUid();
      adoptSession(uid);
      set({ ready: true, uid, user: null, isAnonymous: true });
      return () => undefined;
    }

    const applySession = (user: User | null) => {
      const uid = user?.id ?? localUid();
      const previousUid = get().uid;
      let carriedGuestLibrary = false;

      if (previousUid && previousUid !== uid) {
        // Linked credentials are device-local; clear them when the account
        // changes so one user's AniList identity cannot appear for another.
        void clearAniListToken();
        const emptyLinked: LinkedAccounts = { anilist: null, mal: null };
        writeJson(LINKED_KEY, emptyLinked);
        set({ linked: emptyLinked });

        // Signing into a real account from a guest session: carry the local
        // library across so nothing logged before signup is lost (§5).
        if (isGuestUid(previousUid) && !isGuestUid(uid)) {
          localStore.migrate(previousUid, uid, { overwrite: false });
          // It belongs to the account now. A copy left behind would come back at
          // the next sign-in, undoing deletions or landing in someone else's account.
          localStore.clear(previousUid);
          carriedGuestLibrary = true;
        }
      }

      adoptSession(uid);
      set({
        ready: true,
        user,
        uid,
        isAnonymous: !user || Boolean(user.is_anonymous),
      });

      // A guest's writes were never queued - there was no account to push them
      // to - so the migrated library exists only on this device until it is
      // queued here. Without this the whole pre-signup library silently never
      // reaches the backend and is lost on reinstall.
      if (carriedGuestLibrary) useLibraryStore.getState().queueFullResync();

      if (user) void useLibraryStore.getState().sync();
    };
    /*
     * Open with the account saved on this device rather than waiting to hear from
     * the server. Offline it answers "nobody", which swapped the account's library
     * for an empty guest one, and only after retrying for up to half a minute. If
     * the session really has ended, a SIGNED_OUT event follows.
     */
    void storedUser().then((user) => {
      if (user && !get().ready) applySession(user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session || event !== 'INITIAL_SESSION') {
        applySession(session?.user ?? null);
        return;
      }
      void storedUser().then((user) => {
        // A real event may have settled it while storage was being read.
        if (!get().ready) applySession(user);
      });
    });
    return () => {
      setAniListTokenRejectedHandler(null);
      listener.subscription.unsubscribe();
    };
  },

  setLinked: (patch) => {
    const linked = { ...get().linked, ...patch };
    set({ linked });
    writeJson(LINKED_KEY, linked);
  },

  markUpgradePromptShown: () => {
    set({ upgradePromptShown: true });
    writeJson(UPGRADE_PROMPT_KEY, true);
  },

  shouldPromptUpgrade: (entryCount) =>
    get().isAnonymous && !get().upgradePromptShown && entryCount >= UPGRADE_PROMPT_THRESHOLD,

  startFresh: () => {
    const uid = localUid();
    const linked: LinkedAccounts = { anilist: null, mal: null };
    writeJson(LINKED_KEY, linked);
    set({ uid, user: null, isAnonymous: true, linked, upgradePromptShown: false });
    adoptSession(uid);
  },
}));

function adoptSession(uid: string): void {
  useSettingsStore.getState().setUid(uid);
  useLibraryStore.getState().hydrate(uid);
}
