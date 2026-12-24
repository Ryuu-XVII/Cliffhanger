import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  getMediaByIds,
  getMediaListCollection,
  getViewer,
  hasAniListToken,
  saveMediaListEntry,
} from '@/api/anilist';
import { LIST_STATUSES, type CustomList, type LibraryEntry, type ListStatus } from '@/data/models';
import { fromAniListStatus, toAniListStatus, toSnapshot } from '@/data/transforms';
import { fuzzyDateToTimestamp, parseIsoDay, timestampToFuzzyDate } from '@/utils/time';
import { useLibraryStore } from '@/stores/libraryStore';

/**
 * F-20 import and F-21 export.
 *
 * Export is explicitly non-negotiable: a user must be able to leave with their
 * data - and to come back with it. The JSON carries everything and is readable
 * again by `importFromJson`; the XML is MAL-compatible so it imports into
 * MyAnimeList and anything else that reads that format.
 *
 * Import is idempotent by construction: entries are keyed by anilistId (§8), so
 * re-importing the same list updates in place instead of duplicating.
 */

export interface ExportPayload {
  format: 'cliffhanger-library';
  version: 1;
  exportedAt: string;
  entryCount: number;
  entries: LibraryEntry[];
  /** Missing from backups made before 1.0.8. */
  lists?: CustomList[];
}

export function buildJsonExport(entries: LibraryEntry[], lists: CustomList[] = []): string {
  const payload: ExportPayload = {
    format: 'cliffhanger-library',
    version: 1,
    exportedAt: new Date().toISOString(),
    entryCount: entries.length,
    entries,
    lists,
  };
  return JSON.stringify(payload, null, 2);
}

const MAL_STATUS: Record<ListStatus, string> = {
  WATCHING: 'Watching',
  PLANNING: 'Plan to Watch',
  COMPLETED: 'Completed',
  ON_HOLD: 'On-Hold',
  DROPPED: 'Dropped',
  REWATCHING: 'Watching',
};

export function buildMalXmlExport(entries: LibraryEntry[]): string {
  const anime = entries
    .filter((entry) => entry.mediaType === 'ANIME')
    .map((entry) => {
      const started = timestampToFuzzyDate(entry.startedAt);
      const finished = timestampToFuzzyDate(entry.completedAt);
      const seriesTitle = entry.snapshot.title.romaji ?? entry.snapshot.title.english ?? '';
      const malScore = entry.score === null ? 0 : Math.round(entry.score / 10);
      return [
        '  <anime>',
        `    <series_animedb_id>${entry.malId ?? 0}</series_animedb_id>`,
        `    <series_title><![CDATA[${cdata(seriesTitle)}]]></series_title>`,
        `    <series_episodes>${entry.snapshot.totalEpisodes ?? 0}</series_episodes>`,
        `    <my_watched_episodes>${entry.progress}</my_watched_episodes>`,
        `    <my_start_date>${malDate(started)}</my_start_date>`,
        `    <my_finish_date>${malDate(finished)}</my_finish_date>`,
        `    <my_score>${malScore}</my_score>`,
        `    <my_status>${MAL_STATUS[entry.status]}</my_status>`,
        `    <my_times_watched>${entry.rewatches}</my_times_watched>`,
        `    <my_comments><![CDATA[${cdata(entry.notes)}]]></my_comments>`,
        '    <update_on_import>1</update_on_import>',
        '  </anime>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8" ?>',
    '<myanimelist>',
    '  <myinfo>',
    '    <user_export_type>1</user_export_type>',
    `    <user_total_anime>${entries.filter((entry) => entry.mediaType === 'ANIME').length}</user_total_anime>`,
    '  </myinfo>',
    anime,
    '</myanimelist>',
    '',
  ].join('\n');
}

/** `]]>` would end the section early and let a note inject its own XML. */
function cdata(value: string): string {
  return value.replaceAll(']]>', ']]]]><![CDATA[>');
}

function malDate(date: { year: number; month: number; day: number } | null): string {
  if (!date) return '0000-00-00';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

/** Writes the export to a real file and hands it to the share sheet. */
export async function shareExport(
  contents: string,
  filename: string,
  mimeType: string,
): Promise<string> {
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(contents);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Export your library' });
  }
  return file.uri;
}

export interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
}

export interface AniListSyncResult {
  pushed: number;
  failed: number;
}

/**
 * Pushes local progress, scores and notes to AniList after an explicit action.
 *
 * AniList is rate limited to 30 writes a minute, so a large library takes real
 * minutes to push. `onProgress` exists so the caller can say how far along it
 * is rather than showing an unmoving spinner for a quarter of an hour.
 */
export async function syncToAniList(
  entries: LibraryEntry[],
  onProgress?: (done: number, total: number) => void,
): Promise<AniListSyncResult> {
  if (!hasAniListToken()) throw new Error('Link your AniList account first');
  const result: AniListSyncResult = { pushed: 0, failed: 0 };
  let done = 0;
  for (const entry of entries) {
    try {
      await saveMediaListEntry({
        mediaId: entry.anilistId,
        status: toAniListStatus(entry.status),
        score: entry.score,
        progress: entry.progress,
        progressVolumes: entry.progressVolumes,
        repeat: entry.rewatches,
        notes: entry.notes,
        private: entry.private,
        startedAt: timestampToFuzzyDate(entry.startedAt),
        completedAt: timestampToFuzzyDate(entry.completedAt),
      });
      result.pushed += 1;
    } catch {
      result.failed += 1;
    }
    done += 1;
    onProgress?.(done, entries.length);
  }
  return result;
}

/**
 * F-20 - pull the linked AniList account list into the local library. Existing
 * entries are updated rather than duplicated, and a local edit that is newer
 * than the remote one is kept (same last-write-wins rule as sync).
 */
export async function importFromAniList(): Promise<ImportResult> {
  const viewer = await getViewer();
  const [animeLists, mangaLists] = await Promise.all([
    getMediaListCollection(viewer.id, 'ANIME'),
    getMediaListCollection(viewer.id, 'MANGA'),
  ]);
  const lists = [...animeLists, ...mangaLists];

  const store = useLibraryStore.getState();
  const result: ImportResult = { added: 0, updated: 0, skipped: 0 };
  const incoming: LibraryEntry[] = [];

  // A title can be on several custom lists as well as its status list, or on a
  // custom list alone when AniList is told to hide it from the status ones.
  const seen = new Set<number>();
  for (const list of [...lists].sort((a, b) => Number(a.isCustomList) - Number(b.isCustomList))) {
    for (const remote of list.entries) {
      if (remote.media && seen.has(remote.media.id)) continue;
      if (remote.media) seen.add(remote.media.id);
      const media = remote.media;
      if (!media) {
        result.skipped += 1;
        continue;
      }

      const existing = store.entries[String(media.id)];
      const remoteUpdatedAt = (remote.updatedAt ?? 0) * 1000;

      if (existing && existing.updatedAt > remoteUpdatedAt) {
        result.skipped += 1;
        continue;
      }

      const entry: LibraryEntry = {
        anilistId: media.id,
        malId: media.idMal ?? null,
        mediaType: media.type === 'MANGA' ? 'MANGA' : 'ANIME',
        status: fromAniListStatus(remote.status),
        progress: remote.progress ?? 0,
        progressVolumes: remote.progressVolumes ?? undefined,
        score: remote.score && remote.score > 0 ? remote.score : null,
        rewatches: remote.repeat ?? 0,
        notes: remote.notes ?? '',
        startedAt: fuzzyDateToTimestamp(remote.startedAt),
        completedAt: fuzzyDateToTimestamp(remote.completedAt),
        updatedAt: remoteUpdatedAt || Date.now(),
        customListIds: existing?.customListIds ?? [],
        notify: existing?.notify ?? null,
        private: remote.private ?? false,
        snapshot: toSnapshot(media),
      };

      incoming.push(entry);
      if (existing) result.updated += 1;
      else result.added += 1;
    }
  }

  /*
   * One store write for the whole import rather than one per row - restoring
   * individually re-serialised the entire library and the entire sync queue
   * each time, which made a few thousand entries quadratic.
   *
   * `origin: 'anilist'` stops F-23 mirroring these straight back out again.
   * `preserveUpdatedAt` keeps AniList's own edit time on each row: stamping
   * them with the import time instead made every entry look locally newer than
   * its remote counterpart, so the *next* import skipped all of them.
   */
  store.restoreMany(incoming, { origin: 'anilist', preserveUpdatedAt: true });

  return result;
}

/**
 * F-20/F-21 round trip. The JSON export is the app's own backup format and was
 * previously write-only: it could be produced and shared but nothing could read
 * it back, so a user restoring from their own backup had no path in.
 *
 * Entries are keyed by anilistId (§8), so this is idempotent like every other
 * import, and it keeps whichever copy of a title was edited most recently.
 */
export function importFromJson(raw: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('That file is not valid JSON');
  }

  const payload = parsed as Partial<ExportPayload> | null;
  if (!payload || payload.format !== 'cliffhanger-library' || !Array.isArray(payload.entries)) {
    throw new Error('That is not a Cliffhanger export');
  }

  const store = useLibraryStore.getState();
  const result: ImportResult = { added: 0, updated: 0, skipped: 0 };
  const incoming: LibraryEntry[] = [];

  for (const candidate of payload.entries) {
    const entry = sanitiseImportedEntry(candidate);
    if (!entry) {
      result.skipped += 1;
      continue;
    }

    const existing = store.entries[String(entry.anilistId)];
    // Same last-write-wins rule as sync: a newer local edit is not clobbered.
    if (existing && existing.updatedAt > entry.updatedAt) {
      result.skipped += 1;
      continue;
    }

    incoming.push(entry);
    if (existing) result.updated += 1;
    else result.added += 1;
  }

  // Before the entries, which refer to them.
  store.restoreLists((Array.isArray(payload.lists) ? payload.lists : []).flatMap(sanitiseImportedList));
  store.restoreMany(incoming, { preserveUpdatedAt: true });
  return result;
}

/**
 * An export can be hand-edited or come from an older build, so nothing in it is
 * trusted. Anything without a usable AniList id is reported as skipped rather
 * than written as a half-formed entry.
 */
function sanitiseImportedEntry(value: unknown): LibraryEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<LibraryEntry>;

  const anilistId = Number(raw.anilistId);
  if (!Number.isInteger(anilistId) || anilistId <= 0) return null;

  const status: ListStatus =
    raw.status && LIST_STATUSES.includes(raw.status) ? raw.status : 'PLANNING';
  const snapshot = raw.snapshot;

  return {
    anilistId,
    malId: typeof raw.malId === 'number' ? raw.malId : null,
    mediaType: raw.mediaType === 'MANGA' ? 'MANGA' : 'ANIME',
    status,
    progress: Math.max(0, Number(raw.progress) || 0),
    progressVolumes:
      typeof raw.progressVolumes === 'number' ? Math.max(0, raw.progressVolumes) : undefined,
    score: typeof raw.score === 'number' ? raw.score : null,
    rewatches: Math.max(0, Number(raw.rewatches) || 0),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
    completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : null,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    customListIds: Array.isArray(raw.customListIds)
      ? raw.customListIds.filter((id): id is string => typeof id === 'string')
      : [],
    notify: typeof raw.notify === 'boolean' ? raw.notify : null,
    private: raw.private === true,
    snapshot: {
      title: {
        romaji: snapshot?.title?.romaji ?? null,
        english: snapshot?.title?.english ?? null,
        native: snapshot?.title?.native ?? null,
      },
      coverImage: snapshot?.coverImage ?? null,
      bannerImage: snapshot?.bannerImage ?? null,
      totalEpisodes: snapshot?.totalEpisodes ?? null,
      episodeMinutes: snapshot?.episodeMinutes ?? null,
      format: snapshot?.format ?? null,
      airingStatus: snapshot?.airingStatus ?? null,
      nextAiringAt: snapshot?.nextAiringAt ?? null,
      genres: Array.isArray(snapshot?.genres) ? snapshot.genres : [],
      averageScore: snapshot?.averageScore ?? null,
      totalChapters: snapshot?.totalChapters ?? null,
      totalVolumes: snapshot?.totalVolumes ?? null,
    },
  };
}

function sanitiseImportedList(value: unknown): CustomList[] {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<CustomList>;
  if (typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !raw.name.trim()) return [];
  return [{
    id: raw.id,
    name: raw.name.trim(),
    order: Number(raw.order) || 0,
    createdAt: Number(raw.createdAt) || Date.now(),
  }];
}

interface ParsedMalEntry {
  startedAt: number | null;
  completedAt: number | null;
  malId: number;
  title: string;
  progress: number;
  score: number;
  status: string;
  rewatches: number;
  notes: string;
}

/**
 * Parses a MyAnimeList XML export. This is a deliberately small, tolerant
 * parser rather than a dependency: MAL exports are flat and predictable, and a
 * full XML stack is not worth the bundle size.
 */
export function parseMalXml(xml: string): ParsedMalEntry[] {
  const entries: ParsedMalEntry[] = [];
  const blocks = xml.match(/<anime>[\s\S]*?<\/anime>/g) ?? [];

  for (const block of blocks) {
    const malId = Number(tag(block, 'series_animedb_id'));
    if (!Number.isFinite(malId) || malId <= 0) continue;

    entries.push({
      malId,
      title: tag(block, 'series_title'),
      progress: Number(tag(block, 'my_watched_episodes')) || 0,
      score: Number(tag(block, 'my_score')) || 0,
      status: tag(block, 'my_status'),
      rewatches: Number(tag(block, 'my_times_watched')) || 0,
      notes: tag(block, 'my_comments'),
      startedAt: parseIsoDay(tag(block, 'my_start_date')),
      completedAt: parseIsoDay(tag(block, 'my_finish_date')),
    });
  }

  return entries;
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  if (!match?.[1]) return '';
  return match[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

function fromMalStatus(status: string): ListStatus {
  switch (status.toLowerCase()) {
    case 'watching':
      return 'WATCHING';
    case 'completed':
      return 'COMPLETED';
    case 'on-hold':
      return 'ON_HOLD';
    case 'dropped':
      return 'DROPPED';
    case 'plan to watch':
    default:
      return 'PLANNING';
  }
}

/**
 * MAL exports key off malId, but §4.6 forbids keying an entry off anything but
 * the AniList id - so every parsed row is resolved to its AniList counterpart
 * before it is written. Rows that cannot be resolved are reported, not guessed.
 */
export async function importFromMalXml(xml: string): Promise<ImportResult & { unresolved: string[] }> {
  const parsed = parseMalXml(xml);
  const result: ImportResult & { unresolved: string[] } = {
    added: 0,
    updated: 0,
    skipped: 0,
    unresolved: [],
  };
  if (parsed.length === 0) return result;

  const store = useLibraryStore.getState();
  const incoming: LibraryEntry[] = [];

  // AniList can return media by MAL id in bulk, which keeps this to a handful
  // of requests rather than one per row (§4.5).
  const byMalId = new Map<number, Awaited<ReturnType<typeof getMediaByIds>>[number]>();
  const malIds = parsed.map((item) => item.malId);
  const media = await getMediaByIdMalBatch(malIds);
  for (const item of media) {
    if (item.idMal) byMalId.set(item.idMal, item);
  }

  for (const row of parsed) {
    const match = byMalId.get(row.malId);
    if (!match) {
      result.unresolved.push(row.title || String(row.malId));
      continue;
    }

    const existing = store.entries[String(match.id)];
    const entry: LibraryEntry = {
      anilistId: match.id,
      malId: match.idMal ?? row.malId,
      mediaType: match.type === 'MANGA' ? 'MANGA' : 'ANIME',
      status: fromMalStatus(row.status),
      progress: row.progress,
      // A blank in the file is something MAL was never told, not a reason to erase it here.
      score: row.score > 0 ? row.score * 10 : (existing?.score ?? null),
      rewatches: row.rewatches || (existing?.rewatches ?? 0),
      notes: row.notes || (existing?.notes ?? ''),
      startedAt: row.startedAt ?? existing?.startedAt ?? null,
      completedAt: row.completedAt ?? existing?.completedAt ?? null,
      updatedAt: Date.now(),
      customListIds: existing?.customListIds ?? [],
      notify: existing?.notify ?? null,
      private: existing?.private ?? false,
      snapshot: toSnapshot(match),
    };

    incoming.push(entry);
    if (existing) result.updated += 1;
    else result.added += 1;
  }

  store.restoreMany(incoming);
  return result;
}

/** AniList caps a Page at 50 rows, which sets the batch size here. */
const MAL_LOOKUP_BATCH = 50;

/** AniList exposes idMal_in on the Page query; batched to stay within the cap. */
async function getMediaByIdMalBatch(malIds: number[]) {
  const { anilistRequest } = await import('@/api/anilist/client');
  const { MEDIA_LITE_FRAGMENT } = await import('@/api/anilist/queries');
  const query =
    MEDIA_LITE_FRAGMENT +
    '\nquery ByMal($ids: [Int], $perPage: Int!) { Page(page: 1, perPage: $perPage) { media(idMal_in: $ids) { ...MediaLite } } }';

  const results: Awaited<ReturnType<typeof getMediaByIds>> = [];
  for (let index = 0; index < malIds.length; index += MAL_LOOKUP_BATCH) {
    const chunk = malIds.slice(index, index + MAL_LOOKUP_BATCH);
    const data = await anilistRequest<{ Page: { media: typeof results | null } | null }>(query, {
      ids: chunk,
      perPage: chunk.length,
    });
    results.push(...(data.Page?.media ?? []));
  }
  return results;
}
