import React from 'react';
import { View } from 'react-native';

import { describeDelay, type AiringInfo } from '@/api/animeschedule';
import type { AniListAiringSchedule } from '@/api/anilist/types';
import { Banner } from '@/ui/Banner';
import { formatCountdown } from '@/utils/time';

/**
 * F-14, with the thing AniList cannot tell you.
 *
 * AniList's `nextAiringEpisode` is authoritative for the episode number but it
 * has no notion of a broadcast slipping or a series going on break - it simply
 * keeps counting down to a slot that nothing will air in. AnimeSchedule tracks
 * exactly that, so when it reports a delay that is what leads.
 */
export function AiringPanel({
  nextAiring,
  info,
}: {
  nextAiring: AniListAiringSchedule | null;
  info: AiringInfo | null | undefined;
}) {
  const delay = describeDelay(info?.delay ?? null);
  const subAt = info?.subAt ?? null;
  const subs = subAt !== null && subAt > Date.now()
    ? `Subs in ${formatCountdown(Math.floor((subAt - Date.now()) / 1000))}.`
    : null;
  // From the broadcast time: timeUntilAiring was only right when it was fetched.
  const untilNext = nextAiring ? nextAiring.airingAt - Math.floor(Date.now() / 1000) : 0;
  const next = nextAiring && untilNext > 0
    ? `Episode ${nextAiring.episode} airs in ${formatCountdown(untilNext)}${delay ? ' as scheduled' : ''}.`
    : null;
  const aired = info?.episodesAired && info.totalEpisodes
    ? `${info.episodesAired} of ${info.totalEpisodes} aired so far.`
    : null;

  if (!next && !delay && !subs) return null;

  return (
    <View style={{ paddingTop: 20, gap: 8 }}>
      {delay ? <Banner icon="info" message={delay} /> : null}
      {next || subs ? <Banner icon="bell" message={[next, subs, aired].filter(Boolean).join(' ')} /> : null}
    </View>
  );
}
