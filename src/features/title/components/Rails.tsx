import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { ScrollView, View } from 'react-native';

import type {
  AniListCharacterEdge,
  AniListMediaLite,
  AniListRelationEdge,
  AniListStaffEdge,
} from '@/api/anilist/types';
import type { StreamingOption } from '@/api/streaming';
import { relationLabel } from '@/data/transforms';
import { resolveTitle } from '@/data/titles';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { Button } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { SectionHeader } from '@/ui/Header';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

/** F-02 related entries: sequels, prequels, side stories. */
export function RelationsRail({ edges }: { edges: AniListRelationEdge[] | null | undefined }) {
  const router = useRouter();
  const language = useSettingsStore((state) => state.settings.titleLanguage);

  const valid = (edges ?? []).filter(
    (edge): edge is AniListRelationEdge & { node: AniListMediaLite } =>
      edge.node !== null && edge.node !== undefined,
  );
  if (valid.length === 0) return null;

  return (
    <RailShell title="Related">
      {valid.map((edge) => (
        <PressableScale
          key={`${edge.node.id}:${edge.relationType ?? ''}`}
          onPress={() =>
            router.push({ pathname: '/title/[id]', params: { id: String(edge.node.id) } })
          }
          radiusFrom={radii.art}
          rotateTo={0}
          accessibilityLabel={`${resolveTitle(edge.node.title, language)}, ${relationLabel(edge.relationType)}`}
          style={{ width: 112 }}
        >
          <Cover
            uri={edge.node.coverImage?.large ?? edge.node.coverImage?.extraLarge ?? null}
            width={112}
            height={158}
            radius={radii.art}
          />
          <Text variant="label" numberOfLines={1} style={{ marginTop: 8 }}>
            {resolveTitle(edge.node.title, language)}
          </Text>
          <Text variant="small" colour="onSurfaceVariant" numberOfLines={1}>
            {relationLabel(edge.relationType)}
          </Text>
        </PressableScale>
      ))}
    </RailShell>
  );
}

/** F-26 recommendations - AniList's own edges, no ML anywhere near it. */
export function RecommendationsRail({ items }: { items: AniListMediaLite[] }) {
  const router = useRouter();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  if (items.length === 0) return null;

  return (
    <RailShell title="If you like this">
      {items.map((media) => (
        <PressableScale
          key={media.id}
          onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(media.id) } })}
          radiusFrom={radii.art}
          rotateTo={0}
          accessibilityLabel={resolveTitle(media.title, language)}
          style={{ width: 112 }}
        >
          <Cover
            uri={media.coverImage?.large ?? media.coverImage?.extraLarge ?? null}
            width={112}
            height={158}
            radius={radii.art}
          />
          <Text variant="label" numberOfLines={2} style={{ marginTop: 8 }}>
            {resolveTitle(media.title, language)}
          </Text>
        </PressableScale>
      ))}
    </RailShell>
  );
}

/** F-29 characters and their voice actors. */
export function CharactersRail({ edges }: { edges: AniListCharacterEdge[] | null | undefined }) {
  const valid = (edges ?? []).filter((edge) => edge.node !== null);
  if (valid.length === 0) return null;

  return (
    <RailShell title="Characters">
      {valid.map((edge) => {
        const actor = edge.voiceActors?.find((voice) => voice.languageV2 === 'Japanese') ?? edge.voiceActors?.[0];
        return (
          <View key={edge.node?.id} style={{ width: 104 }}>
            <Cover
              uri={edge.node?.image?.large ?? null}
              width={104}
              height={140}
              radius={radii.art}
              accessibilityLabel={edge.node?.name?.full ?? 'Character'}
            />
            <Text variant="label" numberOfLines={2} style={{ marginTop: 8 }}>
              {edge.node?.name?.full ?? 'Unknown'}
            </Text>
            {actor?.name?.full ? (
              <Text variant="small" colour="onSurfaceVariant" numberOfLines={1}>
                {actor.name.full}
              </Text>
            ) : null}
          </View>
        );
      })}
    </RailShell>
  );
}

/** F-29 staff browsing: show the main credits returned by AniList. */
export function StaffRail({ edges }: { edges: AniListStaffEdge[] | null | undefined }) {
  const valid = (edges ?? []).filter((edge) => edge.node !== null);
  if (valid.length === 0) return null;

  return (
    <RailShell title="Staff">
      {valid.map((edge) => (
        <View key={`${edge.node?.id}:${edge.role ?? ''}`} style={{ width: 104 }}>
          <Cover
            uri={edge.node?.image?.large ?? null}
            width={104}
            height={140}
            radius={radii.art}
            accessibilityLabel={edge.node?.name?.full ?? 'Staff member'}
          />
          <Text variant="label" numberOfLines={2} style={{ marginTop: 8 }}>
            {edge.node?.name?.full ?? 'Unknown'}
          </Text>
          <Text variant="small" colour="onSurfaceVariant" numberOfLines={2}>
            {edge.role ?? 'Staff'}
          </Text>
        </View>
      ))}
    </RailShell>
  );
}

/**
 * F-22 streaming availability. These are official licensor links from AniList
 * only - the app never links to an unlicensed source (§1 non-goals, §12 store
 * compliance) and never embeds video.
 */
export function StreamingRow({ options }: { options: StreamingOption[] }) {
  if (options.length === 0) return null;

  return (
    <View style={{ marginTop: 30, gap: 12 }}>
      <SectionHeader title="Where to watch" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: spacing.gutter }}>
        {options.map((option) => (
          <Button
            key={option.id}
            label={option.label}
            variant="secondary"
            accessibilityHint="Opens the streaming service in your browser"
            onPress={() => void WebBrowser.openBrowserAsync(option.url)}
            style={{ flexGrow: 1, flexBasis: '45%' }}
          />
        ))}
      </View>
    </View>
  );
}

function RailShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 30, gap: 14 }}>
      <SectionHeader title={title} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.gutter, gap: 12, alignItems: 'flex-start' }}
      >
        {children}
      </ScrollView>
    </View>
  );
}
