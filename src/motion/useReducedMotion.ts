import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion as useSystemReducedMotion } from 'react-native-reanimated';

import { useSettingsStore } from '@/stores/settingsStore';

const listeners = new Set<() => void>();
let current: boolean | undefined;
let stopListening: (() => void) | undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!stopListening) {
    let active = true;
    let receivedEvent = false;
    const update = (enabled: boolean) => {
      if (enabled === current) return;
      current = enabled;
      for (const notify of listeners) notify();
    };
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      receivedEvent = true;
      update(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !receivedEvent) update(enabled);
    }).catch(() => undefined);
    stopListening = () => {
      active = false;
      sub.remove();
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stopListening?.();
    stopListening = undefined;
  };
}

function getSnapshot(): boolean | undefined {
  return current;
}

/**
 * §9 constraint: every animation needs a reduced fallback.
 * Sources are OR'd — the OS switch or the in-app override both count.
 */
export function useReducedMotion(): boolean {
  const initial = useSystemReducedMotion();
  const osReduced = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const appReduced = useSettingsStore((s) => s.settings.reduceMotion);
  return (osReduced ?? initial) || appReduced;
}
