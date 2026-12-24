import { useSyncExternalStore } from 'react';

import { readJson, writeJson } from '@/api/kv';
import { isGuestUid } from '@/data/localStore';
import { supabase } from '@/data/supabase';

export type InboxItem = {
  id: string;
  title: string;
  body: string;
  time: number;
  read: boolean;
} & ({ kind: 'daily'; day: string } | { kind: 'airing'; anilistId: number; episode?: number });

const listeners = new Set<() => void>();
const empty: InboxItem[] = [];
const cache = new Map<string, InboxItem[]>();
const key = (uid: string) => 'notify:inbox:v1:' + uid;

function itemsFor(uid: string): InboxItem[] {
  let items = cache.get(uid);
  if (!items) {
    items = readJson<InboxItem[]>(key(uid)) ?? [];
    cache.set(uid, items);
  }
  return items;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useDeviceInbox(uid: string | null): InboxItem[] {
  return useSyncExternalStore(subscribe, () => uid ? itemsFor(uid) : empty, () => empty);
}

export function saveInboxItem(uid: string, item: InboxItem): void {
  const items = itemsFor(uid);
  if (items.some(({ id }) => id === item.id)) return;
  updateInbox(uid, [item, ...items].sort((a, b) => b.time - a.time).slice(0, 100));
}

export function readInboxItem(uid: string, id: string): void {
  const items = itemsFor(uid);
  if (items.some((item) => item.id === id && !item.read)) {
    updateInbox(uid, items.map((item) => item.id === id ? { ...item, read: true } : item));
  }
}

type AiringRead = { anilist_id: number; episode: number; read_at: string };
const airingReadsKey = (uid: string) => 'notify:airing-reads:' + uid;

export async function markAiringInboxRead(uid: string, item: Extract<InboxItem, { kind: 'airing' }>): Promise<void> {
  saveInboxItem(uid, { ...item, read: true });
  readInboxItem(uid, item.id);
  if (isGuestUid(uid) || !item.episode) return;

  const storageKey = airingReadsKey(uid);
  const pending = readJson<Record<string, AiringRead>>(storageKey) ?? {};
  if (!pending[item.id]) {
    pending[item.id] = { anilist_id: item.anilistId, episode: item.episode, read_at: new Date().toISOString() };
    writeJson(storageKey, Object.fromEntries(Object.entries(pending).slice(-100)));
  }
  await syncAiringInboxReads(uid);
}

export async function syncAiringInboxReads(uid: string | null): Promise<void> {
  if (!uid || isGuestUid(uid)) return;
  const storageKey = airingReadsKey(uid);
  const pending = readJson<Record<string, AiringRead>>(storageKey);
  if (!pending || Object.keys(pending).length === 0) return;

  try {
    const { data, error } = await supabase.rpc('mark_airing_inbox_read', {
      account_id: uid, receipts: Object.values(pending),
    });
    if (error || !Array.isArray(data) || data.length === 0) return;

    // Preserve any additional receipts queued while the request was running.
    const remaining = readJson<Record<string, AiringRead>>(storageKey);
    if (!remaining) return;
    for (const { anilist_id, episode } of data) {
      const id = `airing:${anilist_id}:${episode}`;
      if (remaining[id]?.read_at === pending[id]?.read_at) delete remaining[id];
    }
    writeJson(storageKey, remaining);
  } catch {
    // Retry after reconnecting or after the server archives the episode.
  }
}

export function clearDeviceInboxCache(): void {
  cache.clear();
  for (const listener of listeners) listener();
}

function updateInbox(uid: string, items: InboxItem[]): void {
  cache.set(uid, items);
  writeJson(key(uid), items);
  for (const listener of listeners) listener();
}
