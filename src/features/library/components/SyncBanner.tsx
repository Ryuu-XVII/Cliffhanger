import React from 'react';

import { useOnline } from '@/api/useOnline';
import { useLibraryStore } from '@/stores/libraryStore';
import { Banner } from '@/ui/Banner';

function changeCount(pending: number): string {
  return `${pending} ${pending === 1 ? 'change' : 'changes'}`;
}

const spaced = { marginBottom: 14 };

/**
 * F-10 requires a clear sync-pending indicator. It appears only when there is
 * something to say - queued writes or a conflict - and never as permanent
 * chrome, because a badge that is always there stops being read.
 */
export function SyncBanner() {
  const pending = useLibraryStore((state) => state.pending);
  const syncing = useLibraryStore((state) => state.syncing);
  const conflict = useLibraryStore((state) => state.conflictWarning);
  const dismissConflict = useLibraryStore((state) => state.dismissConflict);
  const sync = useLibraryStore((state) => state.sync);
  // Shared with Discover so the two can never disagree about being offline.
  const offline = !useOnline();

  if (conflict) {
    return <Banner icon="info" message={conflict} actionLabel="Dismiss" onPress={dismissConflict} style={spaced} />;
  }

  if (offline) {
    return (
      <Banner
        icon="cloud"
        message={
          pending > 0
            ? `You’re offline. ${changeCount(pending)} will sync when you reconnect.`
            : 'You’re offline. Your library is still here.'
        }
        style={spaced}
      />
    );
  }

  if (pending > 0) {
    return (
      <Banner
        icon="refresh"
        message={syncing ? 'Syncing your changes' : `${changeCount(pending)} waiting to sync`}
        actionLabel={syncing ? undefined : 'Sync now'}
        onPress={syncing ? undefined : () => void sync({ retry: true })}
        style={spaced}
      />
    );
  }

  return null;
}
