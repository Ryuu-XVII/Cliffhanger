import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import type { AiringScheduleItem } from '@/api/anilist';
import { resolveTitle } from '@/data/titles';
import { useReducedMotion } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { airingCountdown, formatClock } from '@/utils/time';
import { Text } from '@/ui/Text';

/** Rings out like a signal beside the next broadcast. */
function LiveDot() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const ring = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    ring.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(ring);
  }, [reduced, ring]);
  const animated = useAnimatedStyle(() => ({ opacity: 0.7 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 2.2 }] }));
  const dot = { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.error } as const;
  return (
    <View style={dot}>
      {reduced ? null : <Animated.View style={[StyleSheet.absoluteFill, dot, animated]} />}
    </View>
  );
}

/**
 * F-14 - one broadcast: time, title, episode, and how long until it airs. The
 * parent passes `now`, ticking once a minute.
 */
export function AiringRow({
  item,
  isNext,
  now,
}: {
  item: AiringScheduleItem;
  /** The very next broadcast is the only one lit. */
  isNext: boolean;
  now: Date;
}) {
  const router = useRouter();
  const language = useSettingsStore((state) => state.settings.titleLanguage);

  const media = item.media;
  if (!media) return null;

  const title = resolveTitle(media.title, language);
  const clock = formatClock(item.airingAt);
  const countdown = airingCountdown(item.airingAt, now);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/title/[id]', params: { id: String(media.id) } })}
      accessibilityRole="button"
      accessibilityLabel={`${title}, episode ${item.episode}, airs at ${clock}${countdown ? `, ${countdown}` : ''}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text variant="displaySm" numberOfLines={1} style={{ minWidth: 62 }}>{clock}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="row" numberOfLines={1}>{title}</Text>
        <Text variant="small" colour="onSurfaceVariant">{`Episode ${item.episode}`}</Text>
      </View>
      {countdown && isNext ? <LiveDot /> : null}
      {countdown ? (
        <Text variant="label" colour={isNext ? 'error' : 'onSurfaceVariant'}>{countdown}</Text>
      ) : null}
    </Pressable>
  );
}
