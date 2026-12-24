export type RecommendationTitle = { english: string | null; romaji: string | null; native: string | null };

export interface Candidate {
  id: number;
  title: RecommendationTitle;
  coverImage: { large: string | null } | null;
  genres: string[] | null;
  status: string | null;
  format: string | null;
  averageScore: number | null;
  popularity: number | null;
  isAdult: boolean | null;
  startDate: { year: number | null; month: number | null; day: number | null } | null;
  tags?: Array<{ name: string; rank: number; isGeneralSpoiler: boolean; isMediaSpoiler: boolean; isAdult: boolean }> | null;
  source?: string | null;
}

export interface TasteEntry {
  anilistId: number;
  mediaType?: string;
  status: string;
  progress: number;
  score: number | null;
  rewatches: number;
  updatedAt: number;
  snapshot: { title: RecommendationTitle; genres: string[]; format: string | null; totalEpisodes?: number | null };
}

export interface RelatedCandidate {
  from: number;
  media: Candidate;
  sequel: boolean;
  votes?: number;
}

export interface DailyPick {
  id: number;
  title: RecommendationTitle;
  cover: string | null;
  genres: string[];
  adult: boolean;
  availability: 'upcoming' | 'airing' | 'released';
  premiere: Candidate['startDate'];
  reason:
    | { kind: 'planned' | 'trending' }
    | { kind: 'sequel' | 'similar'; title: RecommendationTitle }
    | { kind: 'genre'; genre: string }
    | { kind: 'theme'; theme: string };
}

const text = (value: unknown, limit: number): string | null =>
  typeof value === 'string' && value.length <= limit ? value : null;

/**
 * Rows are written directly by accounts, and their genres go into a catalogue
 * query shared by a whole batch. Keeps only bounded fields of the right type.
 */
export function cleanTasteEntry(data: unknown, anilistId: number): TasteEntry | null {
  const raw = data as Partial<TasteEntry> | null;
  const snapshot = raw?.snapshot;
  if (!raw || !snapshot || typeof snapshot !== 'object') return null;
  const status = text(raw.status, 20);
  if (!status) return null;
  const number = (value: unknown) => (typeof value === 'number' ? value : null);
  const genres: unknown[] = Array.isArray(snapshot.genres) ? snapshot.genres.slice(0, 40) : [];
  return {
    anilistId,
    mediaType: text(raw.mediaType, 20) ?? undefined,
    status,
    progress: number(raw.progress) ?? 0,
    score: number(raw.score),
    rewatches: number(raw.rewatches) ?? 0,
    updatedAt: number(raw.updatedAt) ?? Number.NaN,
    snapshot: {
      title: {
        english: text(snapshot.title?.english, 500),
        romaji: text(snapshot.title?.romaji, 500),
        native: text(snapshot.title?.native, 500),
      },
      genres: genres.filter((genre): genre is string => text(genre, 40) !== null),
      format: text(snapshot.format, 20),
      totalEpisodes: number(snapshot.totalEpisodes),
    },
  };
}

const DAY_MS = 86_400_000;
const weights: Record<string, number> = {
  PLANNING: 0.75, WATCHING: 1.25, REWATCHING: 2.35, COMPLETED: 1.55, ON_HOLD: 0.15, DROPPED: -1.25,
};

/** Fingerprint only the inputs that affect recommendations or eligibility. */
export function tasteSignature(entries: TasteEntry[], showAdult: boolean): string {
  const inputs = entries.filter((entry) => entry.mediaType !== 'MANGA').sort((a, b) => a.anilistId - b.anilistId)
    .map((entry) => [
      entry.anilistId, entry.status, entry.score ?? null, entry.progress ?? 0, entry.rewatches ?? 0,
      entry.snapshot.format ?? null, entry.snapshot.totalEpisodes ?? null, [...(entry.snapshot.genres ?? [])].sort(),
    ]);
  let hash = 2166136261;
  for (const char of JSON.stringify([2, showAdult, inputs])) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return inputs.length + ':' + (hash >>> 0).toString(16);
}

function tasteWeight(entry: TasteEntry, now: number, ratingCenter: number): number {
  const base = weights[entry.status] ?? 0;
  const updatedAt = Number.isFinite(entry.updatedAt) ? entry.updatedAt : now;
  const daysAgo = Math.max(0, now - updatedAt) / DAY_MS;
  const recency = 0.55 + 0.45 * Math.exp(-daysAgo / 210);
  const intent = entry.status === 'PLANNING' || entry.status === 'WATCHING' ? Math.exp(-daysAgo / 24) * 0.8 : 0;
  const rating = entry.score && entry.score > 0
    ? (entry.score - 65) / 21 + (entry.score - ratingCenter) / 20 : 0;
  const progress = Math.min(1, (entry.progress || 0) / (entry.snapshot.totalEpisodes || 12));
  const engagement = base > 0 && entry.status !== 'PLANNING' ? progress * 0.65 + Math.log1p(entry.rewatches || 0) * 0.55 : 0;
  const weight = base + rating + engagement;
  return (entry.status === 'DROPPED' ? Math.min(-0.8, weight) : weight) * recency + intent;
}

function profileWeights(entries: TasteEntry[], now: number): Map<number, number> {
  const scored = entries.filter((entry) => entry.score && entry.score > 0);
  const center = (72 * 5 + scored.reduce((sum, entry) => sum + (entry.score ?? 0), 0)) / (5 + scored.length);
  return new Map(entries.map((entry) => [entry.anilistId, tasteWeight(entry, now, center)]));
}

export function anchorIds(entries: TasteEntry[], now: number): number[] {
  const anime = entries.filter((entry) => entry.mediaType !== 'MANGA');
  const weight = profileWeights(anime, now);
  const recent = anime.filter((entry) => ['WATCHING', 'PLANNING', 'REWATCHING'].includes(entry.status) && (weight.get(entry.anilistId) ?? 0) > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.anilistId - b.anilistId)
    .slice(0, 2);
  const favorite = anime.filter((entry) => (weight.get(entry.anilistId) ?? 0) > 0.5)
    .sort((a, b) => weight.get(b.anilistId)! - weight.get(a.anilistId)! || a.anilistId - b.anilistId);
  const selected = new Set(recent.map(({ anilistId }) => anilistId));
  const seenGenres = new Set(recent.flatMap((entry) => entry.snapshot.genres ?? []));
  for (const entry of favorite) {
    if (selected.size >= 5) break;
    const genres = entry.snapshot.genres ?? [];
    if (genres.length && genres.every((genre) => seenGenres.has(genre))) continue;
    selected.add(entry.anilistId);
    for (const genre of genres) seenGenres.add(genre);
  }
  for (const entry of favorite) {
    if (selected.size >= 5) break;
    selected.add(entry.anilistId);
  }
  const negative = anime.filter((entry) => (weight.get(entry.anilistId) ?? 0) < -0.5)
    .sort((a, b) => weight.get(a.anilistId)! - weight.get(b.anilistId)! || a.anilistId - b.anilistId)
    .slice(0, 2);
  return [...selected, ...negative.map(({ anilistId }) => anilistId)];
}

export function plannedIds(entries: TasteEntry[]): number[] {
  return entries.filter((entry) => entry.mediaType !== 'MANGA' && entry.status === 'PLANNING' && !entry.progress)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.anilistId - b.anilistId)
    .slice(0, 6)
    .map((entry) => entry.anilistId);
}

export function discoveryGenres(entries: TasteEntry[], now: number): string[] {
  const anime = entries.filter((entry) => entry.mediaType !== 'MANGA');
  const weights = profileWeights(anime, now);
  const profile: Evidence = new Map();
  for (const entry of anime) {
    const genres = [...new Set(entry.snapshot.genres ?? [])];
    const weight = (weights.get(entry.anilistId) ?? 0) / Math.sqrt(Math.max(1, genres.length));
    for (const genre of genres) observe(profile, genre, weight);
  }
  return [...profile.keys()].map((genre) => ({ genre, fit: preference(profile, genre, 3) }))
    .filter(({ fit }) => fit > 0.12)
    .sort((a, b) => b.fit - a.fit || a.genre.localeCompare(b.genre))
    .slice(0, 2).map(({ genre }) => genre);
}

export function dailyDate(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

export function isDailyDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function themes(media: Candidate | undefined): Array<[string, number]> {
  return (media?.tags ?? []).filter((tag) => !tag.isAdult && !tag.isGeneralSpoiler && !tag.isMediaSpoiler && tag.rank >= 65)
    .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name)).slice(0, 12)
    .map(({ name, rank }) => [name, rank / 100]);
}

type Evidence = Map<string, { net: number; mass: number }>;

function observe(profile: Evidence, feature: string, weight: number) {
  const previous = profile.get(feature);
  profile.set(feature, { net: (previous?.net ?? 0) + weight, mass: (previous?.mass ?? 0) + Math.abs(weight) });
}

function preference(profile: Evidence, feature: string, prior: number): number {
  const evidence = profile.get(feature);
  return evidence ? evidence.net / (prior + evidence.mass) : 0;
}

export function rankDailyPicks({
  catalogue, related, anchorMedia = [], entries, recentIds, day, now, showAdult,
}: {
  catalogue: Candidate[];
  related: RelatedCandidate[];
  anchorMedia?: Candidate[];
  entries: TasteEntry[];
  recentIds: number[];
  day: string;
  now: number;
  showAdult: boolean;
}): DailyPick[] {
  const library = new Map(entries.filter((entry) => entry.mediaType !== 'MANGA').map((entry) => [entry.anilistId, entry]));
  const weightsByTitle = profileWeights([...library.values()], now);
  const themeProfile: Evidence = new Map();
  const genreProfile: Evidence = new Map();
  const formatProfile: Evidence = new Map();
  const sourceProfile: Evidence = new Map();
  const affinities = new Map<number, { best: number; support: number; against: number; anchor?: number; reason?: DailyPick['reason'] }>();
  const recent = new Set(recentIds);
  const candidates = new Map([...catalogue, ...related.map(({ media }) => media)].map((media) => [media.id, media]));
  const metadata = new Map([...candidates, ...anchorMedia.map((media) => [media.id, media] as const)]);

  for (const entry of library.values()) {
    const weight = weightsByTitle.get(entry.anilistId) ?? 0;
    const media = metadata.get(entry.anilistId);
    for (const genre of new Set(media?.genres ?? entry.snapshot.genres ?? [])) observe(genreProfile, genre, weight);
    for (const [theme, relevance] of themes(media)) observe(themeProfile, theme, weight * relevance);
    if (entry.snapshot.format) observe(formatProfile, entry.snapshot.format, weight);
    if (media?.source) observe(sourceProfile, media.source, weight);
  }
  const relationships = new Set<string>();
  for (const { from, media, sequel, votes } of [...related].sort((a, b) => Number(b.sequel) - Number(a.sequel) || a.from - b.from)) {
    const source = library.get(from);
    const relationship = from + ':' + media.id;
    if (!source || relationships.has(relationship)) continue;
    relationships.add(relationship);
    const weight = weightsByTitle.get(from) ?? 0;
    const confidence = sequel ? 1.65 : 0.55 + Math.min(0.6, Math.log1p(Math.max(0, votes ?? 0)) / 8);
    const strength = Math.max(-3.5, Math.min(3.5, weight)) * confidence;
    const affinity = affinities.get(media.id) ?? { best: 0, support: 0, against: 0 };
    if (strength < 0) affinity.against += -strength;
    else {
      affinity.support += strength;
      if (strength > affinity.best) {
        affinity.best = strength;
        affinity.anchor = from;
        affinity.reason = { kind: sequel ? 'sequel' : 'similar', title: source.snapshot.title };
      }
    }
    affinities.set(media.id, affinity);
  }

  const themeByCandidate = new Map([...candidates.values()].map((media) => [media.id, themes(media)]));
  const themeCounts = new Map<string, number>();
  for (const features of themeByCandidate.values()) {
    for (const [theme] of features) themeCounts.set(theme, (themeCounts.get(theme) ?? 0) + 1);
  }
  const ranked: Array<{ pick: DailyPick; score: number; motifs: Set<string>; anchor?: number }> = [];
  for (const media of candidates.values()) {
    const saved = library.get(media.id);
    const planned = saved?.status === 'PLANNING' && !saved.progress;
    if ((saved && !planned) || (media.isAdult && !showAdult) || !media.title) continue;
    const availability = media.status === 'NOT_YET_RELEASED' ? 'upcoming'
      : media.status === 'RELEASING' ? 'airing'
      : media.status === 'FINISHED' ? 'released' : null;
    if (!availability) continue;

    const genres = media.genres ?? [];
    const genreMatches = genres.map((genre) => ({ genre, fit: preference(genreProfile, genre, 4) }))
      .sort((a, b) => b.fit - a.fit);
    const genreFit = genreMatches.reduce((sum, { fit }) => sum + fit, 0) / Math.sqrt(Math.max(1, genres.length));
    const themeMatches = (themeByCandidate.get(media.id) ?? []).map(([name, relevance]) => {
      const rarity = 0.65 + 0.35 * Math.log((candidates.size + 1) / ((themeCounts.get(name) ?? 0) + 1));
      return { name, fit: preference(themeProfile, name, 3) * relevance * Math.min(1.6, rarity) };
    });
    const strongestTheme = [...themeMatches].sort((a, b) => b.fit - a.fit)[0];
    const themeFit = themeMatches.reduce((sum, { fit }) => sum + fit, 0) / Math.sqrt(Math.max(1, themeMatches.length));
    const formatFit = media.format ? preference(formatProfile, media.format, 7) : 0;
    const sourceFit = media.source ? preference(sourceProfile, media.source, 8) : 0;
    const affinity = affinities.get(media.id);
    const popularity = Math.max(0, media.popularity ?? 0);
    const confidence = popularity / (popularity + 2_000);
    const quality = ((media.averageScore ?? 72) - 72) * confidence / 24 + Math.log10(1 + popularity) / 7;
    // Stable within a day, with a small daily rotation for closely matched titles.
    let hash = media.id;
    for (const char of day) hash = Math.imul(hash ^ char.charCodeAt(0), 0x45d9f3b);
    const rotation = (hash >>> 0) / 0xffffffff;
    const graphFit = affinity ? affinity.best + Math.log1p(affinity.support - affinity.best) * 0.85 - Math.log1p(affinity.against) * 2.6 : 0;
    const score = genreFit * 3.2 + themeFit * 3.4 + formatFit * 0.65 + sourceFit * 0.4 + quality + rotation * 0.36
      + graphFit + (planned ? 2.4 : 0) - (recent.has(media.id) ? 13 : 0);
    const strongestGenre = genreMatches[0];
    const pick: DailyPick = {
      id: media.id, title: media.title, cover: media.coverImage?.large ?? null,
      genres, adult: media.isAdult === true, availability, premiere: media.startDate,
      reason: planned ? { kind: 'planned' }
        : graphFit > 0.8 && affinity?.reason ? affinity.reason
        : strongestTheme && strongestTheme.fit > 0.25 ? { kind: 'theme', theme: strongestTheme.name }
        : strongestGenre && strongestGenre.fit > 0.12 ? { kind: 'genre', genre: strongestGenre.genre }
        : { kind: 'trending' },
    };
    ranked.push({ pick, score, motifs: new Set(themeMatches.map(({ name }) => name)), anchor: affinity?.anchor });
  }

  const picks: DailyPick[] = [];
  const selected: typeof ranked = [];
  for (let index = 0; index < 5 && ranked.length > 0; index += 1) {
    // Reserve two upcoming slots and two watch-now slots if available.
    const wantUpcoming = index === 1 || index === 3;
    const eligible = index < 4 ? ranked.filter(({ pick }) => (pick.availability === 'upcoming') === wantUpcoming) : ranked;
    const pool = eligible.length ? eligible : ranked;
    const adjusted = ({ pick, score, motifs, anchor }: (typeof ranked)[number]) => score - selected.reduce((sum, prior) => {
      const sharedThemes = [...motifs].filter((theme) => prior.motifs.has(theme)).length;
      const sharedGenres = pick.genres.filter((genre) => prior.pick.genres.includes(genre)).length;
      return sum + 0.22 * sharedGenres + 0.18 * sharedThemes + (anchor && anchor === prior.anchor ? 0.85 : 0);
    }, 0);
    const [best] = pool.sort((a, b) => adjusted(b) - adjusted(a) || a.pick.id - b.pick.id);
    if (!best) break;
    picks.push(best.pick);
    ranked.splice(ranked.indexOf(best), 1);
    selected.push(best);
  }
  return picks;
}

type GraphQL = <T>(query: string, variables: Record<string, unknown>) => Promise<T>;
type MediaPage<T> = { media: T[] };
type Anchor = Candidate & {
  relations: { edges: Array<{ relationType: string; node: Candidate & { type: string } }> };
  recommendations: { nodes: Array<{ rating: number | null; mediaRecommendation: Candidate & { type: string } | null }> };
};

const FIELDS = `
  id type title { english romaji native } coverImage { large } genres status format
  averageScore popularity isAdult startDate { year month day }
  source(version: 2) tags { name rank isGeneralSpoiler isMediaSpoiler isAdult }
`;

export async function fetchCatalogue(request: GraphQL, day: string, showAdult: boolean): Promise<Candidate[]> {
  const genres = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];
  const dayNumber = Math.floor(Date.parse(day) / DAY_MS);
  const { upcoming, airing, classics, discovery } = await request<{
    upcoming: MediaPage<Candidate>; airing: MediaPage<Candidate>;
    classics: MediaPage<Candidate>; discovery: MediaPage<Candidate>;
  }>(`
    query DailyCatalogue($page: Int!, $genre: String!, $adult: Boolean, $after: FuzzyDateInt) {
      upcoming: Page(perPage: 45) {
        media(type: ANIME, status: NOT_YET_RELEASED, isAdult: $adult, sort: POPULARITY_DESC, startDate_greater: $after) { ${FIELDS} }
      }
      airing: Page(perPage: 30) {
        media(type: ANIME, status: RELEASING, isAdult: $adult, sort: TRENDING_DESC) { ${FIELDS} }
      }
      classics: Page(page: $page, perPage: 40) {
        media(type: ANIME, status: FINISHED, isAdult: $adult, sort: POPULARITY_DESC) { ${FIELDS} }
      }
      discovery: Page(perPage: 30) {
        media(type: ANIME, status: FINISHED, isAdult: $adult, genre: $genre, sort: SCORE_DESC) { ${FIELDS} }
      }
    }`, {
    page: 1 + (dayNumber % 9), genre: genres[dayNumber % genres.length],
    adult: showAdult ? undefined : false,
    after: Number(new Date((dayNumber - 1) * DAY_MS).toISOString().slice(0, 10).replaceAll('-', '')),
  });
  return [...upcoming.media, ...airing.media, ...classics.media, ...discovery.media];
}

export async function fetchPlanned(request: GraphQL, ids: number[]): Promise<Candidate[]> {
  const planned: Candidate[] = [];
  for (let offset = 0; offset < ids.length; offset += 40) {
    const batch = ids.slice(offset, offset + 40);
    const { Page } = await request<{ Page: MediaPage<Candidate> }>(`
      query RecommendationPlans($ids: [Int], $size: Int!) {
        Page(perPage: $size) { media(type: ANIME, id_in: $ids) { ${FIELDS} } }
      }`, { ids: batch, size: batch.length });
    planned.push(...Page.media);
  }
  return planned;
}

export async function fetchGenreDiscovery(request: GraphQL, day: string, genres: string[]): Promise<Map<string, Candidate[]>> {
  const result = new Map<string, Candidate[]>();
  const dayNumber = Math.floor(Date.parse(day) / DAY_MS);
  const from = Number(new Date((dayNumber - 1) * DAY_MS).toISOString().slice(0, 10).replaceAll('-', ''));
  for (let offset = 0; offset < genres.length; offset += 4) {
    const batch = genres.slice(offset, offset + 4);
    const variables = Object.fromEntries(batch.map((genre, index) => ['genre' + index, genre]));
    const declarations = batch.map((_, index) => '$genre' + index + ': String!').join(', ');
    const groups = batch.map((_, index) => `
      watch${index}: Page(page: $page, perPage: 14) {
        media(type: ANIME, genre: $genre${index}, isAdult: false, status_in: [FINISHED, RELEASING],
          sort: [SCORE_DESC, POPULARITY_DESC]) { ${FIELDS} }
      }
      future${index}: Page(perPage: 8) {
        media(type: ANIME, genre: $genre${index}, isAdult: false, status: NOT_YET_RELEASED,
          startDate_greater: $from, sort: POPULARITY_DESC) { ${FIELDS} }
      }
    `).join('\n');
    const data = await request<Record<string, MediaPage<Candidate>>>(
      `query TasteDiscovery(${declarations}, $from: FuzzyDateInt, $page: Int!) { ${groups} }`,
      { ...variables, from, page: 1 + dayNumber % 6 },
    );
    for (const [index, genre] of batch.entries()) {
      result.set(genre, [...(data['watch' + index]?.media ?? []), ...(data['future' + index]?.media ?? [])]);
    }
  }
  return result;
}

export async function fetchTasteGraph(request: GraphQL, ids: number[]): Promise<{ related: RelatedCandidate[]; anchorMedia: Candidate[] }> {
  const related: RelatedCandidate[] = [];
  const anchorMedia: Candidate[] = [];
  for (let offset = 0; offset < ids.length; offset += 20) {
    const { Page } = await request<{ Page: MediaPage<Anchor> }>(`
      query RecommendationAnchors($ids: [Int], $size: Int!) {
        Page(perPage: $size) {
          media(type: ANIME, id_in: $ids) {
            ${FIELDS}
            relations { edges { relationType node { ${FIELDS} } } }
            recommendations(sort: RATING_DESC, perPage: 6) { nodes { rating mediaRecommendation { ${FIELDS} } } }
          }
        }
      }`, { ids: ids.slice(offset, offset + 20), size: Math.min(20, ids.length - offset) });
    for (const { relations, recommendations, ...anchor } of Page.media) {
      anchorMedia.push(anchor);
      for (const edge of relations?.edges ?? []) {
        if (edge.relationType === 'SEQUEL' && edge.node?.type === 'ANIME') {
          related.push({ from: anchor.id, media: edge.node, sequel: true });
        }
      }
      for (const { mediaRecommendation: media, rating } of recommendations?.nodes ?? []) {
        if (media?.type === 'ANIME' && (rating ?? 0) >= 0) related.push({ from: anchor.id, media, sequel: false, votes: rating ?? 0 });
      }
    }
  }
  return { related, anchorMedia };
}
