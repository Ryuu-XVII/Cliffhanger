import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  anchorIds, discoveryGenres, fetchCatalogue, fetchGenreDiscovery, fetchPlanned, fetchTasteGraph, plannedIds, rankDailyPicks, tasteSignature,
  type Candidate, type DailyPick, type TasteEntry,
} from '../_shared/recommendations.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const PAGE_SIZE = 500;

interface Account {
  account_id: string;
  local_day: string;
  show_adult: boolean;
  library_revision: number;
}

interface Push {
  account_id: string;
  local_day: string;
  push_token: string;
  attempts: number;
}

async function anilist<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('AniList returned HTTP ' + response.status);
  const payload = await response.json().catch(() => null);
  if (!payload?.data || payload.errors?.length) throw new Error('AniList catalogue query failed');
  return payload.data;
}

async function loadEntries(uid: string): Promise<TasteEntry[]> {
  const entries: TasteEntry[] = [];
  let after = 0;
  for (;;) {
    const { data, error } = await db.from('entries').select('anilist_id,data').eq('user_id', uid)
      .gt('anilist_id', after).order('anilist_id').limit(PAGE_SIZE);
    if (error) throw error;
    for (const row of data ?? []) {
      if (row.data?.snapshot && typeof row.data.status === 'string') {
        entries.push({ ...row.data, anilistId: row.anilist_id });
      }
    }
    if (!data || data.length < PAGE_SIZE) return entries;
    after = data[data.length - 1].anilist_id;
  }
}

async function compileBatch(now: number): Promise<{ created: number; failed: number }> {
  const { data, error } = await db.rpc('due_daily_recommendation_accounts', { batch_size: 12 });
  if (error) throw error;
  const accounts = (data ?? []) as Account[];
  const profiles = await Promise.allSettled(accounts.map(async (account) => {
    const [entries, history] = await Promise.all([
      loadEntries(account.account_id),
      db.from('daily_recommendations').select('picks').eq('user_id', account.account_id)
        .lt('day', account.local_day).order('day', { ascending: false }).limit(10),
    ]);
    if (history.error) throw history.error;
    return {
      account, entries, anchors: anchorIds(entries, now), planned: plannedIds(entries), genres: discoveryGenres(entries, now),
      recentIds: (history.data ?? []).flatMap(({ picks }) => (picks as DailyPick[]).map(({ id }) => id)),
    };
  }));
  const loaded = profiles.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
  const catalogues = new Map<string, Promise<Candidate[]>>();
  const discovery = new Map<string, Promise<Map<string, Candidate[]>>>();
  const [graph, plannedMedia] = await Promise.all([
    fetchTasteGraph(anilist, [...new Set(loaded.flatMap(({ anchors }) => anchors))]),
    fetchPlanned(anilist, [...new Set(loaded.flatMap(({ planned }) => planned))]).catch(() => []),
  ]);
  const writes = await Promise.allSettled(loaded.map(async ({ account, entries, anchors, planned, genres, recentIds }) => {
    const { account_id: userId, local_day: day, show_adult: showAdult } = account;
    const key = day + ':' + showAdult;
    let catalog = catalogues.get(key);
    if (!catalog) {
      catalog = fetchCatalogue(anilist, day, showAdult);
      catalogues.set(key, catalog);
    }
    let targeted = discovery.get(day);
    if (!targeted) {
      const interests = [...new Set(loaded.filter((profile) => profile.account.local_day === day).flatMap((profile) => profile.genres))];
      targeted = fetchGenreDiscovery(anilist, day, interests).catch(() => new Map<string, Candidate[]>());
      discovery.set(day, targeted);
    }
    const [general, personalized] = await Promise.all([catalog, targeted]);
    const picks = rankDailyPicks({
      catalogue: [...general, ...genres.flatMap((genre) => personalized.get(genre) ?? []),
        ...plannedMedia.filter(({ id }) => planned.includes(id))],
      related: graph.related.filter(({ from }) => anchors.includes(from)),
      anchorMedia: graph.anchorMedia.filter(({ id }) => anchors.includes(id)),
      entries, recentIds, day, now, showAdult,
    });
    if (picks.length !== 5) return false;
    const { data: saved, error: writeError } = await db.rpc('save_adaptive_daily_picks', {
      account_id: userId, local_day: day, ranked_picks: picks, taste_signature: tasteSignature(entries, showAdult),
      library_revision: account.library_revision, show_adult: showAdult,
    });
    if (writeError) throw writeError;
    return saved === true;
  }));
  const created = writes.filter((result) => result.status === 'fulfilled' && result.value).length;
  return { created, failed: accounts.length - created };
}

async function deliver(): Promise<number> {
  const { data, error } = await db.rpc('claim_daily_recommendation_pushes', { batch_size: 100 });
  if (error) throw error;
  const pushes = (data ?? []) as Push[];
  if (!pushes.length) return 0;
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}),
    },
    body: JSON.stringify(pushes.map((push) => ({
      to: push.push_token,
      title: 'Your daily anime picks',
      body: 'Five picks for what to watch now and what to look forward to.',
      channelId: 'recommendations',
      sound: 'default',
      ttl: 12 * 60 * 60,
      data: { kind: 'daily-recommendations', day: push.local_day, accountId: push.account_id },
    }))),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => null);
  const tickets = Array.isArray(payload?.data) ? payload.data : [];
  let accepted = 0;
  await Promise.all(pushes.map(async (push, index) => {
    const ticket = tickets[index];
    const transient = response.status === 429 || ticket?.details?.error === 'MessageRateExceeded';
    const status = ticket?.status === 'ok' ? 'accepted'
      : transient && push.attempts < 3 ? 'pending'
      : ticket?.status === 'error' || response.status < 500 && !response.ok ? 'rejected'
      : 'attempted';
    if (status === 'accepted') accepted += 1;
    const { error: statusError } = await db.from('daily_recommendations').update({ push_status: status })
      .eq('user_id', push.account_id).eq('day', push.local_day).eq('push_attempts', push.attempts);
    if (statusError) console.error('Could not update daily recommendation delivery status', statusError.code);
    if (ticket?.details?.error === 'DeviceNotRegistered') {
      const { error: deviceError } = await db.from('devices').delete()
        .eq('user_id', push.account_id).eq('token', push.push_token);
      if (deviceError) console.error('Could not remove an invalid notification device', deviceError.code);
    }
  }));
  return accepted;
}

Deno.serve(async (request) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return new Response('Unauthorized', { status: 401 });
  }
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const generated = await compileBatch(Date.now()).catch((error) => {
    console.error('Daily recommendations batch failed', error);
    return null;
  });
  const sent = await deliver().catch((error) => {
    console.error('Daily recommendations push failed', error);
    return null;
  });
  return Response.json({ generated, acceptedByExpo: sent }, { status: generated && sent !== null ? 200 : 502 });
});
