import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { AiringScheduleItem } from '@/api/anilist';
import { resolveTitle } from '@/data/titles';
import { groupByDay } from '@/features/home/week';
import { Enter } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';
import { AiringRow } from './AiringRow';

const MAX_COVERS = 3;

/** The week ahead for titles you track. Tap a day to see its times. */
export function AiringWeek({ items, now }: { items: AiringScheduleItem[]; now: Date }) {
  const { colors } = useTheme();
  const language = useSettingsStore((state) => state.settings.titleLanguage);
  const days = useMemo(() => groupByDay(items, now), [items, now]);
  const [picked, setPicked] = useState<string | null>(null);

  // Until a day is picked, show the first one with something on it.
  const selected = days.find((day) => day.key === picked)
    ?? days.find((day) => day.items.length > 0)
    ?? days[0];

  return (
    <View style={{ paddingHorizontal: spacing.gutter, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'flex-start' }}>
        {days.map((day, column) => {
          const active = day.key === selected?.key;
          const weekday = day.date.toLocaleDateString('en-GB', { weekday: 'short' });
          const titles = day.items.map((item) => resolveTitle(item.media?.title, language));
          return (
            <Pressable
              key={day.key}
              onPress={() => setPicked(day.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${weekday} ${day.date.getDate()}. ${titles.length ? titles.join(', ') : 'Nothing airing'}`}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 6,
                paddingTop: 8,
                paddingBottom: 5,
                borderRadius: radii.art,
                backgroundColor: active ? colors.surfaceContainerLow : 'transparent',
              }}
            >
              <View style={{ alignItems: 'center' }}>
                <Text variant="tab" colour={active ? 'onSurface' : 'onSurfaceVariant'}>{weekday}</Text>
                <Text variant="row">{day.date.getDate()}</Text>
              </View>
              {day.items.slice(0, MAX_COVERS).map((item, row) => (
                <Enter key={item.id} from="drop" delay={300 + column * 60 + row * 90}>
                <Cover
                  uri={item.media?.coverImage?.medium ?? item.media?.coverImage?.large ?? null}
                  width={38}
                  height={54}
                  radius={radii.sm}
                  thumbnail
                />
                </Enter>
              ))}
              {day.items.length > MAX_COVERS ? (
                <Text variant="tab" colour="onSurfaceVariant">{`+${day.items.length - MAX_COVERS}`}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 14, paddingTop: 6 }}>
        {selected && selected.items.length > 0 ? (
          selected.items.map((item, index) => (
            <Enter key={`${item.id}:${item.episode}`} index={index} from="right">
            <AiringRow
              item={item}
              now={now}
              isNext={selected === days[0] && index === 0}
            />
            </Enter>
          ))
        ) : (
          <Text variant="body" colour="onSurfaceVariant">Nothing on your lists airs this day.</Text>
        )}
      </View>
    </View>
  );
}
