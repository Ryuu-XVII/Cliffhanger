import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { readPushTickets } from './pushTickets.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);
const anilistEndpoint = 'https://graphql.anilist.co';

/** Expo caps a single push request at 100 messages. */
const PUSH_CHUNK = 100;
/** Rows per entries page; PostgREST would otherwise silently stop at 1000. */
const ENTRY_PAGE = 1000;
/**
 * How far back to look for episodes that have already aired. The job runs
 * hourly, so one hour would be the minimum; two gives a run that was skipped or
 * ran late a chance to catch up, and the receipt table makes the overlap free.
 */
const LOOKBACK_SECONDS = 2 * 3600;

const airingQuery = `query($page:Int!,$from:Int!,$to:Int!){Page(page:$page,perPage:50){pageInfo{hasNextPage} airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){episode airingAt media{id title{romaji english native} coverImage{large}}}}}`;

type TitleSet = { romaji?: string | null; english?: string | null; native?: string | null };
type Airing = { episode: number; airingAt: number; media: { id: number; title: TitleSet | null } | null };

/**
 * §4.6 - the user's title-language preference has to apply here too, not just
 * in-app. Shipping notifications in the wrong language while the in-app title
 * is correct is a named competitor bug the spec forbids repeating.
 */
function resolveTitle(title: TitleSet | null, language: string): string {
  if (!title) return 'New episode';
  const order =
    language === 'english'
      ? ['english', 'romaji', 'native']
      : language === 'native'
        ? ['native', 'romaji', 'english']
        : ['romaji', 'english', 'native'];
  for (const key of order) {
    const value = title[key as keyof TitleSet];
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return 'New episode';
}

/*
 * The window is [now - LOOKBACK_SECONDS, now]: episodes that have *already*
 * aired. It used to be [now, now + 24h] while still pushing immediately, so a
 * user was told "Episode 12 is out" up to a day before it was - and because the
 * receipt is claimed at send time, the correctly timed notification could then
 * never fire at all.
 */
Deno.serve(async (request) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || request.headers.get('authorization') !== 'Bearer ' + cronSecret) return new Response('Unauthorized', { status: 401 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const now = Math.floor(Date.now() / 1000);

  /*
   * Paginated deliberately. A bare select stops at PostgREST's default 1000-row
   * ceiling with no error, so past a thousand active entries across all users
   * everyone after the cut simply stopped receiving notifications - and nothing
   * anywhere would have said so.
   */
  const entries: Array<{ user_id: string; anilist_id: number; data: unknown }> = [];
  for (let from = 0; ; from += ENTRY_PAGE) {
    const { data, error } = await supabase
      .from('entries')
      .select('user_id,anilist_id,data')
      .in('data->>status', ['WATCHING', 'REWATCHING'])
      .order('user_id', { ascending: true })
      .order('anilist_id', { ascending: true })
      .range(from, from + ENTRY_PAGE - 1);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!data || data.length === 0) break;
    entries.push(...data);
    if (data.length < ENTRY_PAGE) break;
  }
  if (entries.length === 0) return Response.json({ sent: 0, claimed: 0 });

  /*
   * Indexed by media id rather than rescanned per airing. That scan was bounded
   * by the old 1000-row ceiling; now that the query pages properly it would be
   * a full pass over every active entry in the database for each of ~50
   * airings, every hour.
   */
  const entriesByMedia = new Map<number, typeof entries>();
  for (const row of entries) {
    const list = entriesByMedia.get(row.anilist_id) ?? [];
    list.push(row);
    entriesByMedia.set(row.anilist_id, list);
  }
  const watched = new Set(entriesByMedia.keys());

  const airings: Airing[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(anilistEndpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: airingQuery, variables: { page, from: now - LOOKBACK_SECONDS, to: now } }) });
    if (!response.ok) return Response.json({ error: 'AniList request failed' }, { status: 502 });
    const payload = await response.json();
    airings.push(...(payload.data?.Page?.airingSchedules ?? []));
    if (!payload.data?.Page?.pageInfo?.hasNextPage) break;
  }

  const relevant = airings.filter((airing) => airing.media && watched.has(airing.media.id));
  if (relevant.length === 0) return Response.json({ sent: 0, claimed: 0 });

  // Batch the per-user lookups instead of querying inside the loop - the old
  // version issued one profile and one devices query per matching entry.
  const userIds = Array.from(new Set(entries.map((row) => row.user_id)));
  const [{ data: profiles }, { data: devices }] = await Promise.all([
    supabase.from('profiles').select('id,settings').in('id', userIds),
    supabase.from('devices').select('user_id,token,timezone_offset_minutes,local_schedule_until,updated_at').in('user_id', userIds).order('updated_at', { ascending: false }),
  ]);

  const settingsByUser = new Map((profiles ?? []).map((row) => [row.id, (row.settings ?? {}) as Record<string, unknown>]));
  const tokensByUser = new Map<string, string[]>();
  /*
   * §11 "Handle timezone correctly - airing times are JST; users are not."
   * The offset is recorded per device at token-registration time; it is not a
   * field on UserSettings, so the old `settings.timezoneOffsetMinutes` read was
   * always undefined and every quiet-hours window was evaluated in UTC. Devices
   * are ordered newest-first above, so the first one seen per user wins.
   */
  const offsetByUser = new Map<string, number>();
  /*
   * How far ahead each *device* has already scheduled alerts for itself.
   *
   * The device half of F-13 covers the next seven days locally, and neither
   * half can see the other's idempotency records, so without this a user with a
   * registered device is notified twice for the same episode - once by their
   * own phone and once by us, back to back.
   *
   * Tracked per token rather than per user on purpose: a phone that schedules
   * locally must not silence a second device that is relying on push.
   */
  const horizonByToken = new Map<string, number>();
  for (const device of devices ?? []) {
    const list = tokensByUser.get(device.user_id) ?? [];
    list.push(device.token);
    tokensByUser.set(device.user_id, list);
    if (!offsetByUser.has(device.user_id)) {
      offsetByUser.set(device.user_id, Number(device.timezone_offset_minutes ?? 0));
    }
    const horizon = Number(device.local_schedule_until ?? 0);
    horizonByToken.set(device.token, Number.isFinite(horizon) ? horizon : 0);
  }

  /** Tokens that will *not* raise this episode on their own. */
  const tokensNeedingPush = (userId: string, airingAt: number): string[] =>
    (tokensByUser.get(userId) ?? []).filter((token) => (horizonByToken.get(token) ?? 0) < airingAt);

  // Work out every notification this run *would* send, before sending any.
  interface Candidate {
    id: string;
    user_id: string;
    anilist_id: number;
    episode: number;
    title: string;
    /** Tokens this candidate still has to reach; never empty. */
    tokens: string[];
  }
  const candidates: Candidate[] = [];

  for (const airing of relevant) {
    const mediaId = airing.media!.id;
    for (const entry of entriesByMedia.get(mediaId) ?? []) {
      const settings = settingsByUser.get(entry.user_id) ?? {};
      const entryData = (entry.data ?? {}) as Record<string, unknown>;

      if (settings.notificationsEnabled !== true) continue;
      if (entryData.notify === false) continue;
      // Opt-in, matching DEFAULT_SETTINGS on the client. Testing for an explicit
      // `false` treated a user with no synced profile row as opted *in*, which
      // is the exact inversion of what the app asks them during onboarding.
      if (entryData.notify !== true && settings.notifyOnAiringDefault !== true) continue;
      // Quiet hours are about when the person is disturbed, so they are tested
      // against the moment this run sends, not against the broadcast time.
      if (isQuietHours(settings.quietHours as { start?: string; end?: string } | null, offsetByUser.get(entry.user_id) ?? 0, now)) continue;

      // Only the devices that are not already going to raise this themselves -
      // see horizonByToken. No such device means nothing to send.
      const tokens = tokensNeedingPush(entry.user_id, airing.airingAt);
      if (tokens.length === 0) continue;

      candidates.push({
        id: entry.user_id + ':' + mediaId + ':' + airing.episode,
        user_id: entry.user_id,
        anilist_id: mediaId,
        episode: airing.episode,
        title: resolveTitle(airing.media!.title, String(settings.titleLanguage ?? 'english')),
        tokens,
      });
    }
  }
  if (candidates.length === 0) return Response.json({ sent: 0, claimed: 0 });

  // Claim each device independently so a failed ticket can be retried without
  // sending the same episode again to devices whose tickets Expo accepted.
  const tokenHashes = new Map<string, Promise<string>>();
  const messages = await Promise.all(candidates.flatMap((candidate) =>
    candidate.tokens.map((token) => ({
      legacyId: candidate.id,
      token,
      receipt: {
        user_id: candidate.user_id,
        anilist_id: candidate.anilist_id,
        episode: candidate.episode,
      },
      message: {
        to: token,
        title: candidate.title,
        body: 'Episode ' + candidate.episode + ' is out.',
        sound: 'default',
        channelId: 'airing',
        data: { anilistId: String(candidate.anilist_id), episode: String(candidate.episode) },
      },
    })),
  ).map(async ({ token, receipt, ...item }) => {
    let hash = tokenHashes.get(token);
    if (!hash) {
      hash = hashToken(token);
      tokenHashes.set(token, hash);
    }
    return { ...item, receipt: { ...receipt, id: item.legacyId + ':' + await hash } };
  }));

  let sent = 0;
  let claimed = 0;
  let rejected = 0;
  let unconfirmed = 0;
  for (let index = 0; index < messages.length; index += PUSH_CHUNK) {
    const chunk = messages.slice(index, index + PUSH_CHUNK);
    // Respect receipts written by the previous per-user sender during rollout.
    const { data: legacy, error: legacyError } = await supabase
      .from('notification_receipts')
      .select('id')
      .in('id', [...new Set(chunk.map((item) => item.legacyId))]);
    if (legacyError) return Response.json({ error: legacyError.message }, { status: 500 });
    const legacyIds = new Set((legacy ?? []).map((row) => row.id));
    const eligible = chunk.filter((item) => !legacyIds.has(item.legacyId));
    if (eligible.length === 0) continue;

    const { data: claims, error: claimError } = await supabase
      .from('notification_receipts')
      .upsert(eligible.map((item) => item.receipt), { onConflict: 'id', ignoreDuplicates: true })
      .select('id');
    if (claimError) return Response.json({ error: claimError.message }, { status: 500 });
    const claimedIds = new Set((claims ?? []).map((row) => row.id));
    const outgoing = eligible.filter((item) => claimedIds.delete(item.receipt.id));
    if (outgoing.length === 0) continue;
    claimed += outgoing.length;

    const ids = outgoing.map((item) => item.receipt.id);
    let outcome;
    try {
      const push = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(outgoing.map((item) => item.message)),
      });
      outcome = push.ok
        ? readPushTickets(ids, (await push.json())?.data)
        : { accepted: 0, rejected: ids, unconfirmed: 0 };
    } catch {
      // Expo may have received the request. Keep the claims when no response
      // confirmed a rejection, so the next run cannot duplicate those alerts.
      unconfirmed += ids.length;
      continue;
    }

    sent += outcome.accepted;
    unconfirmed += outcome.unconfirmed;
    if (outcome.rejected.length > 0) {
      const { error } = await supabase.from('notification_receipts').delete().in('id', outcome.rejected);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      rejected += outcome.rejected.length;
    }
  }

  return Response.json({ sent, claimed, rejected, unconfirmed }, { status: unconfirmed > 0 ? 502 : 200 });
});

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isQuietHours(quiet: { start?: string; end?: string } | null, offset: number, atSeconds: number): boolean {
  if (!quiet?.start || !quiet.end) return false;
  const local = new Date(atSeconds * 1000 + offset * 60_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const parse = (value: string): number | null => {
    const [h, m] = value.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  };
  const start = parse(quiet.start);
  const end = parse(quiet.end);
  // A malformed or empty window means "no quiet hours", never "always quiet" -
  // NaN comparisons are all false, which silently suppressed every alert.
  if (start === null || end === null || start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
