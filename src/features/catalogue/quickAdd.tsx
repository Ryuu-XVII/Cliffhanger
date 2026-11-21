import { Ionicons } from '@expo/vector-icons';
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
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { haptics } from '@/motion';
import { hairline, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { StatusPill } from '@/ui/Indicators';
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

  if (!target) return null;

  const anilistId = targetId(target);
  // Read live rather than trusting the captured target: the sheet stays open
  // across a change, and a stale copy would tick the wrong status.
  const entry = entries[String(anilistId)];
  const title = resolveTitle(targetTitle(target), language);

  const choose = (status: ListStatus) => {
    if (entry) {
      setStatus(anilistId, status);
      toast.show(`Moved to ${STATUS_LABELS[status].toLowerCase()}`, 'success');
    } else if (target.kind === 'media') {
      add(target.media, status);
      toast.show(`Added to ${STATUS_LABELS[status].toLowerCase()}`, 'success');
    }
    void haptics.bump();
    close();
  };

  return (
    <Sheet visible onClose={close} title={entry ? 'Move to list' : 'Add to library'}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md }}>
        <Cover uri={targetCover(target)} width={40} height={60} />
        <Text variant="bodyMd" numberOfLines={2} style={{ flex: 1, marginLeft: spacing.md }}>
          {title}
        </Text>
      </View>

      {STATUS_ORDER.map((status) => (
        <Pressable
          key={status}
          onPress={() => choose(status)}
          accessibilityRole="radio"
          accessibilityState={{ selected: entry?.status === status }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: spacing.md,
            borderBottomWidth: 1,
            borderBottomColor: hairline,
          }}
        >
          <StatusPill status={status} />
          <View style={{ flex: 1 }} />
          {entry?.status === status ? (
            <Ionicons name="checkmark" size={20} color={colors.primary} />
          ) : null}
        </Pressable>
      ))}

      {entry ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              close();
              router.push({ pathname: '/entry/[id]', params: { id: String(anilistId) } });
            }}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${title}`}
            style={{ paddingVertical: spacing.md, flex: 1 }}
          >
            <Text variant="mono" colour={colors.primary} uppercase>
              Edit entry
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const removed = remove(anilistId);
              close();
              if (removed) toast.undo(`Removed ${title}`, () => restore(removed));
            }}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${title} from your library`}
            style={{ paddingVertical: spacing.md, paddingLeft: spacing.md }}
          >
            <Text variant="mono" colour={colors.error} uppercase>
              Remove
            </Text>
          </Pressable>
        </View>
      ) : null}
    </Sheet>
  );
}
