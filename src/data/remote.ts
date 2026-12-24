import type { CustomList, LibraryEntry, UserProfile, UserSettings } from './models';
import { supabase, supabaseConfigured } from './supabase';

export function remoteAvailable(): boolean { return supabaseConfigured; }
function fail(error: { message: string } | null): void { if (error) throw new Error(error.message); }

export async function pushEntry(uid: string, entry: LibraryEntry): Promise<void> {
  const { error } = await supabase.from('entries').upsert({ user_id: uid, anilist_id: entry.anilistId, data: entry, updated_at: entry.updatedAt }); fail(error);
}
/** When each of these titles was last edited on any device. Missing ones are left out. */
export async function entryVersions(uid: string, ids: number[]): Promise<Map<number, number>> {
  const versions = new Map<number, number>();
  for (let index = 0; index < ids.length; index += 200) {
    const { data, error } = await supabase.from('entries').select('anilist_id,updated_at')
      .eq('user_id', uid).in('anilist_id', ids.slice(index, index + 200));
    fail(error);
    for (const row of data ?? []) versions.set(row.anilist_id as number, Number(row.updated_at));
  }
  return versions;
}
export async function deleteEntry(uid: string, anilistId: number): Promise<void> {
  const { error } = await supabase.from('entries').delete().eq('user_id', uid).eq('anilist_id', anilistId); fail(error);
}
export async function pushList(uid: string, list: CustomList): Promise<void> {
  const { error } = await supabase.from('custom_lists').upsert({ user_id: uid, id: list.id, data: list }); fail(error);
}
export async function deleteList(uid: string, listId: string): Promise<void> {
  const { error } = await supabase.from('custom_lists').delete().eq('user_id', uid).eq('id', listId); fail(error);
}
async function readLibraryRows<T>(uid: string, table: 'entries' | 'custom_lists'): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 500;
  const id = table === 'entries' ? 'anilist_id' : 'id';
  for (let offset = 0;; offset += pageSize) {
    const { data, error } = await supabase.from(table).select('data')
      .eq('user_id', uid).order(id).range(offset, offset + pageSize - 1);
    fail(error);
    const page = data ?? [];
    rows.push(...page.map((row) => row.data as T));
    if (page.length < pageSize) return rows;
  }
}

export async function pullLibrary(uid: string): Promise<{
  entries: LibraryEntry[];
  lists: CustomList[];
  authoritative: boolean;
}> {
  const { data, error } = await supabase.rpc('get_library_snapshot', { account_id: uid });
  if (error?.code === 'PGRST202') {
    // Older deployments still support library sync through their existing tables.
    const [entries, lists] = await Promise.all([
      readLibraryRows<LibraryEntry>(uid, 'entries'),
      readLibraryRows<CustomList>(uid, 'custom_lists'),
    ]);
    return { entries, lists, authoritative: false };
  }
  fail(error);
  if (!Array.isArray(data?.entries) || !Array.isArray(data?.lists)) {
    throw new Error('Invalid library snapshot');
  }
  return { entries: data.entries, lists: data.lists, authoritative: true };
}
export async function pushProfile(profile: UserProfile): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({ id: profile.uid, data: profile }); fail(error);
}
export async function pushSettings(uid: string, settings: UserSettings): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({ id: uid, settings }); fail(error);
}
export async function pullProfile(uid: string): Promise<Partial<UserProfile> | null> {
  const { data, error } = await supabase.from('profiles').select('data,settings').eq('id', uid).maybeSingle(); fail(error);
  if (!data) return null; return { ...(data.data as Partial<UserProfile> | undefined), settings: data.settings as UserSettings | undefined };
}
/*
 * Account deletion deliberately lives only in data/auth.ts (`deleteAccount`).
 * There used to be a second entry point here calling the identical RPC but not
 * signing out afterwards, and the settings screen called both in a row - one
 * erase statement run twice, with a misleading "sign in again" toast when the
 * second one found nothing left to delete.
 */
