import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { STATUS_LABELS, STATUS_ORDER, type LibraryEntry, type ListStatus, type MediaType } from '@/data/models';
import { LibraryCard } from '@/features/library/components/LibraryCard';
import { SeriesRow } from '@/features/library/components/SeriesRow';
import { ShufflePicker } from '@/features/library/components/ShufflePicker';
import { SyncBanner } from '@/features/library/components/SyncBanner';
import {
  SORT_LABELS,
  hasActiveFilters,
  useLibraryView,
  useLibraryViewStore,
  type SortKey,
} from '@/features/library/hooks/useLibraryView';
import { nextEpisodeState, useUpcomingEpisodes } from '@/features/progress/nextEpisode';
import { Enter } from '@/motion';
import { countByStatus, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { aspect, spacing } from '@/theme/tokens';
import { Button, IconButton } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { ScreenHeader, SectionHeader } from '@/ui/Header';
import { Refreshable } from '@/ui/PullToRefresh';
import { Screen, TAB_CONTENT_END } from '@/ui/Screen';
import { SegmentedTabs } from '@/ui/SegmentedTabs';
import { Sheet } from '@/ui/Sheet';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';
import { useMinuteClock } from '@/utils/useMinuteClock';

/**
 * F-07. Watching is split by the only thing that matters about it: which shows
 * have an episode to log now, and which are waiting on a broadcast.
 */

/** Title, count, ledge and gaps beneath each cover, for the parallax offset. */
const CARD_CAPTION_HEIGHT = 95;
const GRID_GAP = 14;

type ListItem =
  | { type: 'header'; key: string; title: string; count: number }
  | { type: 'entry'; key: string; entry: LibraryEntry };

export default function LibraryScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();

  // Select the stable entries map, then derive - see countByStatus.
  const allEntriesMap = useLibraryStore((state) => state.entries);
  const counts = useMemo(() => countByStatus(allEntriesMap), [allEntriesMap]);
  const lists = useLibraryStore((state) => state.lists);
  const sync = useLibraryStore((state) => state.sync);
  const layout = useSettingsStore((state) => state.settings.libraryLayout);
  const updateSettings = useSettingsStore((state) => state.update);

  const view = useLibraryViewStore();
  const { entries } = useLibraryView();
  const { upcoming } = useUpcomingEpisodes();
  const now = useMinuteClock();
  const nowSeconds = Math.floor(now.getTime() / 1000);

  // One sheet, not two. Sort lived behind its own icon where nobody found it,
  // and splitting "how the list is ordered" from "what is in the list" made the
  // toolbar four buttons wide for what is really one question.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const filtered = hasActiveFilters(view);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const grid = layout === 'grid';
  const columns = grid ? (width >= 700 ? 4 : 2) : 1;
  const cardWidth = (width - spacing.gutter * 2 - GRID_GAP * (columns - 1)) / columns;

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const entry of Object.values(allEntriesMap)) {
      for (const genre of entry.snapshot.genres) set.add(genre);
    }
    return Array.from(set).sort();
  }, [allEntriesMap]);

  const active = view.status === 'WATCHING' || view.status === 'REWATCHING';
  const items = useMemo<ListItem[]>(() => {
    const row = (entry: LibraryEntry): ListItem => ({ type: 'entry', key: String(entry.anilistId), entry });
    if (grid || !active) return entries.map(row);
    const waiting = entries.filter(
      (entry) => nextEpisodeState(entry, upcoming.get(entry.anilistId), nowSeconds).kind === 'waiting',
    );
    const ready = entries.filter((entry) => !waiting.includes(entry));
    const section = (title: string, group: LibraryEntry[]): ListItem[] =>
      group.length === 0 ? [] : [{ type: 'header', key: title, title, count: group.length }, ...group.map(row)];
    return [...section('Ready to watch', ready), ...section('Waiting for an episode', waiting)];
  }, [entries, grid, active, upcoming, nowSeconds]);

  // Rows queue up only as the list opens. Ones met by scrolling come straight in.
  const listKey = `${layout}:${columns}:${view.status}`;
  const early = useIsEarly(listKey);

  const renderItem = ({ item, index }: { item: ListItem; index: number }) => {
    if (item.type === 'header') {
      return (
        <SectionHeader
          title={item.title}
          meta={String(item.count)}
          inset={false}
          style={{ marginTop: index === 0 ? 0 : 16 }}
        />
      );
    }
    const state = nextEpisodeState(item.entry, upcoming.get(item.entry.anilistId), nowSeconds);
    if (!grid) {
      return (
        <Enter index={early ? index : 0} from="right">
          <SeriesRow entry={item.entry} state={state} now={now} />
        </Enter>
      );
    }
    return (
      <Enter index={early ? index : 0} from="pop">
      <LibraryCard
        entry={item.entry}
        state={state}
        width={cardWidth}
        scrollY={scrollY}
        itemOffset={Math.floor(index / columns) * (cardWidth / aspect.cover + CARD_CAPTION_HEIGHT)}
      />
      </Enter>
    );
  };

  // Only things that can be started tonight are worth being told to watch.
  const startable = view.status === 'PLANNING'
    ? entries.filter((entry) => entry.snapshot.airingStatus !== 'NOT_YET_RELEASED')
    : [];
  const [shuffling, setShuffling] = useState(false);

  const clearFilters = () => {
    view.clearFilters();
    setSearchOpen(false);
  };

  return (
    <Screen motion="tab">
      <ScreenHeader
        title="Library"
        right={
          <>
            <IconButton
              icon="search"
              accessibilityLabel={searchOpen ? 'Hide library search' : 'Search your library'}
              active={searchOpen}
              onPress={() => {
                const next = !searchOpen;
                setSearchOpen(next);
                // Leaving a hidden filter applied is how a library looks empty for
                // no visible reason, so closing the field also clears it.
                if (!next) view.setQuery('');
              }}
            />
            <IconButton
              icon="sliders"
              accessibilityLabel="Sort and filter"
              active={filtered}
              onPress={() => setOptionsOpen(true)}
            />
          </>
        }
      />

      <SegmentedTabs<ListStatus>
        options={STATUS_ORDER.map((status) => ({
          value: status,
          label: STATUS_LABELS[status],
          badge: counts[status],
        }))}
        value={view.status}
        onChange={view.setStatus}
        accessibilityLabel="Filter by list"
      />

      {searchOpen ? (
        <Field
          icon="search"
          value={view.query}
          onChangeText={view.setQuery}
          onClear={() => view.setQuery('')}
          placeholder="Find in your library"
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Find a title in your library"
          style={{ marginHorizontal: spacing.gutter, marginTop: 14 }}
        />
      ) : null}

      <Refreshable onRefresh={sync} scrollY={scrollY}>
        {(refresh) => (
      <Animated.FlatList
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        numColumns={columns}
        // A new list replays its entrance and starts from the top.
        key={listKey}
        columnWrapperStyle={columns > 1 ? { gap: GRID_GAP } : undefined}
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...refresh}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: spacing.gutter,
          paddingTop: grid || !active ? 24 : 28,
          paddingBottom: TAB_CONTENT_END,
          gap: grid ? 22 : 18,
        }}
        ListHeaderComponent={
          <View>
            <View style={{ marginHorizontal: -spacing.gutter }}><SyncBanner /></View>
            {startable.length > 1 ? (
              <Button
                label="Pick one for me"
                variant="secondary"
                fullWidth
                accessibilityHint="Opens a random title from your planning list"
                onPress={() => setShuffling(true)}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={{ marginHorizontal: -spacing.gutter }}>
            {filtered ? (
              <EmptyState
                title="Nothing matches"
                message={`No titles in ${STATUS_LABELS[view.status].toLowerCase()} match your filters.`}
                actionLabel="Clear filters"
                onAction={clearFilters}
              />
            ) : (
              <EmptyState
                title={`Nothing in ${STATUS_LABELS[view.status].toLowerCase()}`}
                message={
                  view.status === 'WATCHING'
                    ? 'Add a show here and its next episode is one tap away on Home.'
                    : 'Move titles here from their detail screen.'
                }
                actionLabel="Find something to watch"
                onAction={() => router.push('/search')}
              />
            )}
          </View>
        }
        removeClippedSubviews
        initialNumToRender={8}
        windowSize={9}
      />
        )}
      </Refreshable>

      {shuffling ? <ShufflePicker entries={startable} onClose={() => setShuffling(false)} /> : null}

      <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)} title="Sort and filter">
        <View style={{ gap: 14 }}>
          <Options title="View">
            <Chip label="List" onSheet selected={!grid} onPress={() => updateSettings({ libraryLayout: 'list' })} />
            <Chip label="Covers" onSheet selected={grid} onPress={() => updateSettings({ libraryLayout: 'grid' })} />
          </Options>

          <Options title="Sort by">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => {
              const chosen = view.sort === key;
              return (
                <Chip
                  key={key}
                  onSheet
                  label={chosen ? `${SORT_LABELS[key]} ${view.descending ? '↓' : '↑'}` : SORT_LABELS[key]}
                  selected={chosen}
                  accessibilityLabel={
                    chosen
                      ? `${SORT_LABELS[key]}, ${view.descending ? 'descending' : 'ascending'}. Tap to reverse.`
                      : `Sort by ${SORT_LABELS[key]}`
                  }
                  // Tapping the active sort reverses it, the same gesture the
                  // search screen uses, so direction needs no control of its own.
                  onPress={() => (chosen ? view.toggleDirection() : view.setSort(key))}
                />
              );
            })}
          </Options>

          <Options title="Type">
            {([null, 'ANIME', 'MANGA'] as const).map((value) => (
              <Chip
                key={value ?? 'all'}
                onSheet
                label={value === null ? 'All' : value === 'ANIME' ? 'Anime' : 'Manga'}
                selected={view.mediaType === value}
                onPress={() => view.setMediaType(value as MediaType | null)}
              />
            ))}
          </Options>

          {lists.length > 0 ? (
            <Options title="Custom lists">
              <Chip label="All" onSheet selected={view.listId === null} onPress={() => view.setListId(null)} />
              {lists.map((list) => (
                <Chip
                  key={list.id}
                  onSheet
                  label={list.name}
                  selected={view.listId === list.id}
                  onPress={() => view.setListId(view.listId === list.id ? null : list.id)}
                />
              ))}
            </Options>
          ) : null}

          {genres.length > 0 ? (
            <Options title="Genre">
              <Chip label="Any" onSheet selected={view.genre === null} onPress={() => view.setGenre(null)} />
              {genres.map((genre) => (
                <Chip
                  key={genre}
                  onSheet
                  label={genre}
                  selected={view.genre === genre}
                  onPress={() => view.setGenre(view.genre === genre ? null : genre)}
                />
              ))}
            </Options>
          ) : null}

          {filtered ? (
            <Button
              label="Clear filters"
              variant="secondary"
              fullWidth
              onPress={() => {
                clearFilters();
                setOptionsOpen(false);
              }}
            />
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}

/** True for the first moments after `key` changes. */
function useIsEarly(key: string): boolean {
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), 700);
    return () => clearTimeout(timer);
  }, [key]);
  return settled !== key;
}

function Options({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="row">{title}</Text>
      <ChipGroup>{children}</ChipGroup>
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
