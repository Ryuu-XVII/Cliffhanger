import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

import { isOnline } from './http';

/**
 * Reactive connectivity, for screens that want to explain a failure once rather
 * than repeat it per request.
 *
 * The HTTP layer's `isOnline()` is a plain value read at call time - fine for
 * short-circuiting a fetch, useless for rendering. This subscribes to the same
 * source the root layout wires into that value, so the two always agree, and
 * seeds from it so the first frame is not wrong.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(isOnline);

  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        // Matches the root layout's rule: `isInternetReachable` is null while
        // NetInfo is still probing, and treating that as offline would flash a
        // false banner on every cold start.
        setOnline(state.isConnected === true && state.isInternetReachable !== false);
      }),
    [],
  );

  return online;
}
