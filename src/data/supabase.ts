import './webCrypto';

import { createClient, type User } from '@supabase/supabase-js';

import { sessionStorage } from './sessionStorage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '';
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  '';

export const supabaseConfigured = Boolean(url && key);

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: {
    storage: sessionStorage,
    // Links then carry a one-time code that only the device that asked can redeem,
    // instead of the session itself.
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/**
 * The account saved on this device, read without the network. Supabase reports
 * "no session" when an expired token cannot be refreshed offline, but it keeps
 * the session stored, so the person is still signed in.
 */
export async function storedUser(): Promise<User | null> {
  try {
    const { storageKey } = supabase.auth as unknown as { storageKey: string };
    const saved = JSON.parse((await sessionStorage.getItem(storageKey)) ?? 'null') as { user?: User } | null;
    return saved?.user?.id ? saved.user : null;
  } catch {
    return null;
  }
}
