import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import { create } from 'zustand';

import type { AniListMedia, AniListMediaLite } from '@/api/anilist/types';
import {
  STATUS_LABELS,
  STATUS_ORDER,
  type LibraryEntry,
  type ListStatus,
  type TitleSet,
} from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { availableUnits, bulkAction, bulkLabel, useUpcomingEpisodes } from '@/features/progress/nextEpisode';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { totalUnits, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { haptics } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { Glyph } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

/**
 * Long-press to file a title, from anywhere a cover appears.
 *
 * Changing where something sits used to mean opening the detail screen and
 * coming back, for the one action people repeat most - both while browsing a
 * season and while tidying the library.
 *
 * Two kinds of target, because they can offer different things: a catalogue
 * card may still need adding, while a library card is already in and only needs
 * moving or removing.
 *
 * The sheet is hosted once at the root rather than rendered per card. A season
 * grid holds dozens of cards, and giving each one its own modal would be dozens
 * of mounted sheets to save a single screen transition.
 */
export type QuickAddTarget =
  | { kind: 'media'; media: AniListMediaLite | AniListMedia }
  | { kind: 'entry'; entry: LibraryEntry };

interface QuickAddState {
  target: QuickAddTarget | null;
  open: (target: QuickAddTarget) => void;
  close: () => void;
}

export const useQuickAddStore = create<QuickAddState>((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));

/** Raises the sheet for a catalogue result. */
export function openQuickAddForMedia(media: AniListMediaLite | AniListMedia): void {
  void haptics.press();
  useQuickAddStore.getState().open({ kind: 'media', media });
}

/** Raises the sheet for something already in the library. */
export function openQuickAddForEntry(entry: LibraryEntry): void {
  void haptics.press();
  useQuickAddStore.getState().open({ kind: 'entry', entry });
}

function targetId(target: QuickAddTarget): number {
  return target.kind === 'media' ? target.media.id : target.entry.anilistId;
}

function targetTitle(target: QuickAddTarget): TitleSet {
  if (target.kind === 'entry') return target.entry.snapshot.title;
  const title = target.media.title;
  return {
    romaji: title?.romaji ?? null,
    english: title?.english ?? null,
    native: title?.native ?? null,
  };
}

function targetCover(target: QuickAddTarget): string | null {
  if (target.kind === 'entry') return target.entry.snapshot.coverImage;
  return target.media.coverImage?.extraLarge ?? target.media.coverImage?.large ?? null;
}

export function QuickAddSheet() {
  const router = useRouter();
  const { colors } = useTheme();
  const target = useQuickAddStore((state) => state.target);
  const close = useQuickAddStore((state) => state.close);

  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const entries = useLibraryStore((state) => state.entries);
  const add = useLibraryStore((state) => state.add);
  const setStatus = useLibraryStore((state) => state.setStatus);
  const remove = useLibraryStore((state) => state.remove);
  const restore = useLibraryStore((state) => state.restore);

  const { logMany } = useProgressActions();
  const { upcoming } = useUpcomingEpisodes();

  if (!target) return null;

  const anilistId = targetId(target);
  // Read live rather than trusting the captured target: the sheet stays open
  // across a change, and a stale copy would tick the wrong status.
  const entry = entries[String(anilistId)];
  const title = resolveTitle(targetTitle(target), language);

  const media = target.kind === 'media' ? target.media : null;
  const isManga = (entry?.mediaType ?? media?.type) === 'MANGA';
  const total = entry
    ? totalUnits(entry)
    : (isManga ? media?.chapters : media?.episodes) ?? null;
  const bulk = bulkAction(
    entry?.progress ?? 0,
    availableUnits({
      status: media?.status ?? entry?.snapshot.airingStatus,
      total,
      nextEpisode: media?.nextAiringEpisode?.episode ?? upcoming.get(anilistId)?.episode,
    }),
    total,
  );

  const choose = (status: ListStatus) => {
    if (entry) {
      setStatus(anilistId, status);
      if (entry.status !== status) {
        toast.undo(`Moved to ${STATUS_LABELS[status].toLowerCase()}`, () => restore(entry));
      }
    } else if (target.kind === 'media') {
      add(target.media, status);
      toast.undo(`Added to ${STATUS_LABELS[status].toLowerCase()}`, () => remove(anilistId));
    }
    void haptics.bump();
    close();
  };

  return (
    <Sheet visible onClose={close} title={entry ? 'Move to list' : 'Add to library'}>
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Cover uri={targetCover(target)} width={48} height={68} radius={radii.DEFAULT} />
          <Text variant="row" numberOfLines={2} style={{ flex: 1 }}>{title}</Text>
        </View>

        {bulk ? (
          <Button
            icon="check"
            label={bulkLabel(bulk, isManga)}
            fullWidth
            onPress={() => {
              void haptics.bump();
              close();
              logMany(media ?? anilistId, bulk);
            }}
          />
        ) : null}

        <View accessibilityRole="radiogroup">
          {STATUS_ORDER.map((status) => {
            const selected = entry?.status === status;
            return (
              <Pressable
                key={status}
                onPress={() => choose(status)}
                accessibilityRole="radio"
                accessibilityLabel={STATUS_LABELS[status]}
                accessibilityState={{ selected, checked: selected }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  minHeight: 48,
                  paddingVertical: 13,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text variant="row" style={{ flex: 1 }}>{STATUS_LABELS[status]}</Text>
                {selected ? <Glyph name="check" color={colors.onSurface} /> : null}
              </Pressable>
            );
          })}
        </View>

        {entry ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label="Edit entry"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => {
                close();
                router.push({ pathname: '/entry/[id]', params: { id: String(anilistId) } });
              }}
            />
            <Button
              label="Remove"
              variant="danger"
              accessibilityHint={`Removes ${title} from your library`}
              style={{ flex: 1 }}
              onPress={() => {
                const removed = remove(anilistId);
                close();
                if (removed) toast.undo(`Removed ${title}`, () => restore(removed));
              }}
            />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
