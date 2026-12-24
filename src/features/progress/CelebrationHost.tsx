import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { useMedia } from '@/api/hooks';
import { resolveTitle } from '@/data/titles';
import { totalUnits, unitNoun, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { Celebration } from '@/ui/Celebration';
import { useCelebrationStore } from './useProgressActions';

/**
 * Mounted once at the root so the completion moment can fire from anywhere -
 * the home card, a library card or the detail counter - without each screen
 * carrying its own copy of the overlay.
 */
export function CelebrationHost() {
  const entry = useCelebrationStore((state) => state.entry);
  const rewatchCount = useCelebrationStore((state) => state.rewatchCount);
  const hide = useCelebrationStore((state) => state.hide);
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const router = useRouter();
  const entries = useLibraryStore((state) => state.entries);
  const media = useMedia(entry?.anilistId ?? null);
  const sequel = media.data?.relations?.edges?.find(
    (edge) => edge.relationType === 'SEQUEL' && edge.node && edge.node.type === entry?.mediaType,
  )?.node;
  // Stays on screen once added, as the confirmation: a toast would sit behind this.
  const [addedId, setAddedId] = useState<number | null>(null);
  const offered = entry && sequel && (!entries[String(sequel.id)] || sequel.id === addedId) ? sequel : null;

  return (
    <Celebration
      visible={entry !== null}
      title={entry ? resolveTitle(entry.snapshot.title, language) : ''}
      coverUri={entry?.snapshot.coverImage ?? null}
      total={entry ? (totalUnits(entry) ?? entry.progress) : 0}
      unit={entry ? unitNoun(entry, true) : 'episodes'}
      rewatchCount={rewatchCount}
      sequel={
        offered
          ? {
              title: resolveTitle(offered.title, language),
              added: offered.id === addedId,
              onAdd: () => {
                useLibraryStore.getState().add(offered, 'PLANNING');
                setAddedId(offered.id);
              },
            }
          : undefined
      }
      onDismiss={hide}
      onRate={
        entry
          ? () => {
              const id = entry.anilistId;
              hide();
              router.push({ pathname: '/entry/[id]', params: { id: String(id), focus: 'score' } });
            }
          : undefined
      }
    />
  );
}
