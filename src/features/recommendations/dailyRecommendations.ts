import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { anilistRequest } from '@/api/anilist/client';
import { TTL, withCache } from '@/api/cache';
import { readJson, writeJson } from '@/api/kv';
import { useOnline } from '@/api/useOnline';
import { supabase } from '@/data/supabase';
import { markAiringInboxRead, readInboxItem, saveInboxItem, syncAiringInboxReads, useDeviceInbox, type InboxItem } from '@/features/notifications/inboxStorage';
import { useAuthStore } from '@/stores/authStore';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  anchorIds, dailyDate, discoveryGenres, fetchCatalogue, fetchGenreDiscovery, fetchPlanned, fetchTasteGraph, isDailyDate, plannedIds, rankDailyPicks, tasteSignature,
  type DailyPick,
} from '../../../supabase/functions/_shared/recommendations';

type StoredList = { day: string; picks: DailyPick[]; source?: 'server' | 'device'; inputSignature?: string };
type DailyHistoryRow = { day: string; created_at: string; read_at: string | null };
type AiringHistoryRow = { anilist_id: number; episode: number; title: string; created_at: string; read_at: string | null };
type InboxHistory = { daily: DailyHistoryRow[]; airing: AiringHistoryRow[] };
const historyKey = (uid: string) => ['recommendations', 'inbox', uid] as const;
const storageKey = (uid: string) => 'recommendations:lists:v1:' + uid;
const storedLists = (uid: string) => readJson<StoredList[]>(storageKey(uid)) ?? [];
const heading = 'Your daily anime picks';
const body = 'Five picks for what to watch now and what to look forward to.';
const STALE_MS = 5 * 60 * 1000;

export const availabilityLabels = { upcoming: 'Upcoming', airing: 'Airing now', released: 'Ready to watch' };

export function useDailyDate(): string {
  const [day, setDay] = useState(dailyDate);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(dailyDate(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(update, midnight.getTime() - now.getTime());
    };
    update();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, []);
  return day;
}

function storeList(uid: string, list: StoredList): StoredList {
  const previous = storedLists(uid);
  writeJson(storageKey(uid), [list, ...previous.filter(({ day }) => day !== list.day)]
    .sort((a, b) => b.day.localeCompare(a.day)).slice(0, 30));
  return list;
}

export function useDailyRecommendations(requestedDay?: string, enabled = true) {
  const today = useDailyDate();
  const day = isDailyDate(requestedDay) ? requestedDay : today;
  const isToday = day === today;
  const uid = useAuthStore((state) => state.uid);
  const signedIn = useAuthStore((state) => Boolean(state.user));
  const online = useOnline();
  const showAdult = useSettingsStore((state) => state.settings.showAdult);
  const library = useLibraryStore((state) => isToday && state.uid === uid ? state.entries : null);
  const entries = useMemo(() => Object.values(library ?? {}), [library]);
  const signature = useMemo(() => isToday ? tasteSignature(entries, showAdult) : '', [entries, showAdult, isToday]);

  const query = useQuery<StoredList | null>({
    queryKey: ['recommendations', 'day', uid, day],
    enabled: enabled && Boolean(uid && (!isToday || library)),
    staleTime: STALE_MS,
    refetchOnMount: signedIn ? 'always' : true,
    retry: false,
    gcTime: STALE_MS,
    select: (list) => showAdult || !list ? list : { ...list, picks: list.picks.filter((pick) => !pick.adult) },
    placeholderData: () => {
      const cached = uid ? storedLists(uid).find((list) => list.day === day) : undefined;
      if (signedIn && online && cached?.source !== 'server') return undefined;
      return cached;
    },
    queryFn: async ({ signal }) => {
      if (!uid) return null;
      const cached = storedLists(uid).find((list) => list.day === day);
      let serverError: Error | null = null;
      if (signedIn) {
        const { data, error } = await supabase.from('daily_recommendations')
          .select('picks').eq('user_id', uid).eq('day', day).abortSignal(signal).maybeSingle();
        if (signal.aborted) return null;
        if (Array.isArray(data?.picks) && data.picks.length === 5) {
          return storeList(uid, { day, picks: data.picks as DailyPick[], source: 'server' });
        }
        if (error && error.code !== 'PGRST205') serverError = new Error(error.message);
      }
      if (cached && (cached.source === 'server' || !isToday || cached.inputSignature === signature)) return cached;
      if (!isToday) {
        if (serverError) throw serverError;
        return null;
      }

      if (signal.aborted) return null;
      const now = Date.now();
      const request = <T,>(query: string, variables: Record<string, unknown>) =>
        anilistRequest<T>(query, variables, { signal });
      const anchors = anchorIds(entries, now).sort((a, b) => a - b);
      const plans = plannedIds(entries).sort((a, b) => a - b);
      const genres = discoveryGenres(entries, now).sort();
      const [catalogue, graph, planned, targeted] = await Promise.all([
        withCache(`daily-catalogue:v2:${day}:${showAdult}`, TTL.browse, () => fetchCatalogue(request, day, showAdult)).catch(() => null),
        withCache(`daily-graph:v2:${anchors.join(',')}`, TTL.title, () => fetchTasteGraph(request, anchors))
          .catch(() => null),
        withCache(`daily-plans:v2:${plans.join(',')}`, TTL.browse, () => fetchPlanned(request, plans)).catch(() => []),
        withCache(`daily-discovery:v2:${day}:${genres.join(',')}`, TTL.browse, async () =>
          [...(await fetchGenreDiscovery(request, day, genres)).values()].flat()).catch(() => []),
      ]);
      if (signal.aborted) return null;
      if (!catalogue) {
        if (cached) return cached;
        throw serverError ?? new Error('Could not load the anime catalogue');
      }
      const picks = rankDailyPicks({
        catalogue: [...catalogue, ...targeted, ...planned], related: graph?.related ?? [],
        anchorMedia: graph?.anchorMedia, entries, day, now, showAdult,
        recentIds: storedLists(uid).filter((list) => list.day < day).slice(0, 10).flatMap((list) => list.picks.map(({ id }) => id)),
      });
      if (!picks.length) return null;
      const list: StoredList = { day, picks, inputSignature: signature, source: 'device' };
      if (picks.length === 5 && graph) {
        saveInboxItem(uid, { kind: 'daily', id: 'daily:' + day, day, title: heading, body, time: now, read: false });
        return storeList(uid, list);
      }
      return list;
    },
  });

  // Local previews can adapt to library edits while the published slate remains
  // shared across devices. Refetch once per change, even if the device is offline.
  const lastRefresh = useRef<string>(undefined);
  const { data, isEnabled, isFetching, refetch } = query;
  useEffect(() => {
    if (!isEnabled || !isToday || isFetching || !data || data.source === 'server' || data.inputSignature === signature) return;
    const revision = JSON.stringify([uid, day, signature]);
    if (lastRefresh.current === revision) return;
    lastRefresh.current = revision;
    void refetch({ cancelRefetch: false });
  }, [uid, day, signature, isEnabled, isToday, isFetching, data, refetch]);

  return { day, today, query };
}

export function useRecommendationInbox() {
  const uid = useAuthStore((state) => state.uid);
  const signedIn = useAuthStore((state) => Boolean(state.user));
  const device = useDeviceInbox(uid);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: historyKey(uid ?? ''),
    enabled: Boolean(uid && signedIn),
    staleTime: STALE_MS,
    retry: false,
    queryFn: async ({ signal }): Promise<InboxHistory> => {
      const [daily, airing] = await Promise.all([
        supabase.from('daily_recommendations').select('day,created_at,read_at').eq('user_id', uid)
          .order('day', { ascending: false }).limit(30).abortSignal(signal),
        supabase.from('airing_notification_inbox').select('anilist_id,episode,title,created_at,read_at').eq('user_id', uid)
          .order('created_at', { ascending: false }).limit(50).abortSignal(signal),
      ]);
      const error = [daily.error, airing.error].find((failure) => failure && failure.code !== 'PGRST205');
      if (error) throw new Error(error.message);
      void syncAiringInboxReads(uid);
      return { daily: daily.data ?? [], airing: airing.data ?? [] };
    },
  });
  const byId = new Map(device.map((item) => [item.id, item]));
  for (const row of query.data?.daily ?? []) {
    const id = 'daily:' + row.day;
    byId.set(id, {
      kind: 'daily', id, day: row.day, time: Date.parse(row.created_at), title: heading, body,
      read: row.read_at !== null || byId.get(id)?.read === true,
    });
  }
  for (const row of query.data?.airing ?? []) {
    const id = `airing:${row.anilist_id}:${row.episode}`;
    byId.set(id, {
      kind: 'airing', id, anilistId: row.anilist_id, episode: row.episode,
      time: Date.parse(row.created_at), title: row.title, body: `Episode ${row.episode} is out.`,
      read: row.read_at !== null || byId.get(id)?.read === true,
    });
  }
  const items = [...byId.values()].sort((a, b) => b.time - a.time);

  const markRead = useCallback(async (item: InboxItem) => {
    if (!uid) return;
    if (item.kind === 'airing') return markAiringInboxRead(uid, item);
    saveInboxItem(uid, { ...item, read: true });
    readInboxItem(uid, item.id);
    if (!signedIn) return;
    const readAt = new Date().toISOString();
    const { error } = await supabase.from('daily_recommendations').update({ read_at: readAt })
      .eq('user_id', uid).eq('day', item.day).is('read_at', null);
    if (!error) {
      client.setQueryData<InboxHistory>(historyKey(uid), (history) => history && ({
        ...history, daily: history.daily.map((row) => row.day === item.day ? { ...row, read_at: row.read_at ?? readAt } : row),
      }));
    }
  }, [client, signedIn, uid]);

  return { items, markRead, query };
}
