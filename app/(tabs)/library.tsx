import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { STATUS_LABELS, STATUS_ORDER, type ListStatus, type MediaType } from '@/data/models';
import { LibraryCard } from '@/features/library/components/LibraryCard';
import { LibraryRow } from '@/features/library/components/LibraryRow';
import { SyncBanner } from '@/features/library/components/SyncBanner';
import {
  SORT_LABELS,
  hasActiveFilters,
  useLibraryView,
  useLibraryViewStore,
  type SortKey,
} from '@/features/library/hooks/useLibraryView';
import { displayName, useAuthStore } from '@/stores/authStore';
import { countByStatus, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { aspect, hairline, radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip } from '@/ui/Chip';
import { ScreenHeader } from '@/ui/Header';
import { Input } from '@/ui/Input';
import { Screen, useTabBarClearance } from '@/ui/Screen';
import { SegmentedTabs } from '@/ui/SegmentedTabs';
import { Sheet } from '@/ui/Sheet';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/**
 * F-07. A wall of art, not a wall of grey cards (§10) - gutters are tight so
 * the covers do the talking, and the chrome above them stays quiet.
 */

/** Cover height plus the title/progress block beneath it, per grid row. */
const CARD_CAPTION_HEIGHT = 70;

export default function LibraryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const clearance = useTabBarClearance();

  const name = useAuthStore(displayName);

  // Select the stable entries map, then derive - see countByStatus.
  const allEntriesMap = useLibraryStore((state) => state.entries);
  const counts = useMemo(() => countByStatus(allEntriesMap), [allEntriesMap]);
  const lists = useLibraryStore((state) => state.lists);
  const sync = useLibraryStore((state) => state.sync);
  const syncing = useLibraryStore((state) => state.syncing);
  const layout = useSettingsStore((state) => state.settings.libraryLayout);
  const updateSettings = useSettingsStore((state) => state.update);

  const view = useLibraryViewStore();
  const { entries, total } = useLibraryView();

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

  // Two columns with an 8px gutter - the "media density" rule in DESIGN.md.
  const columns = width >= 700 ? 4 : 2;
  const gutter = spacing.sm;
  const cardWidth = (width - spacing.gutter * 2 - gutter * (columns - 1)) / columns;

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const entry of Object.values(allEntriesMap)) {
      for (const genre of entry.snapshot.genres) set.add(genre);
    }
    return Array.from(set).sort();
  }, [allEntriesMap]);

  const renderItem = useCallback(
    ({ item, index }: { item: (typeof entries)[number]; index: number }) => {
      if (layout === 'list') return <LibraryRow entry={item} />;
      return (
        <LibraryCard
          entry={item}
          width={cardWidth}
          scrollY={scrollY}
          itemOffset={Math.floor(index / columns) * (cardWidth / aspect.cover + CARD_CAPTION_HEIGHT)}
        />
      );
    },
    [layout, cardWidth, columns, scrollY],
  );

  return (
    <Screen motion="tab">
      <ScreenHeader
        overline={trackedLabel(Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0))}
        title="Library"
        onAvatarPress={() => router.push('/(tabs)/profile')} avatarLabel={name} />

      <SegmentedTabs<ListStatus>
        options={STATUS_ORDER.map((status) => ({
          value: status,
          label: STATUS_LABELS[status],
          badge: counts[status],
        }))}
        value={view.status}
        onChange={view.setStatus}
        accessibilityLabel="Filter by list"
        style={{ marginBottom: spacing.md }}
      />

      <View style={toolbarRowStyle}>
        <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ flex: 1 }}>
          {`${total} ${total === 1 ? 'item' : 'items'}`}
        </Text>

        <IconButton
          icon={layout === 'grid' ? 'list-outline' : 'grid-outline'}
          label={layout === 'grid' ? 'Switch to list layout' : 'Switch to grid layout'}
          onPress={() => updateSettings({ libraryLayout: layout === 'grid' ? 'list' : 'grid' })}
        />
        <IconButton
          icon="search-outline"
          label={searchOpen ? 'Hide library search' : 'Search your library'}
          active={view.query.trim().length > 0}
          onPress={() => {
            const next = !searchOpen;
            setSearchOpen(next);
            // Leaving a hidden filter applied is how a library looks empty for
            // no visible reason, so closing the field also clears it.
            if (!next) view.setQuery('');
          }}
        />
        <IconButton
          icon="options-outline"
          label="Sort and filter"
          active={filtered}
          onPress={() => setOptionsOpen(true)}
        />
      </View>

      {searchOpen ? (
        <View style={{ paddingHorizontal: spacing.gutter, marginBottom: spacing.md }}>
          <Input
            value={view.query}
            onChangeText={view.setQuery}
            placeholder="Find in your library..."
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Find a title in your library"
            style={{
              // minHeight, not height: at the largest OS font size a line of body
              // text is taller than this box, and a fixed height clips it.
              minHeight: 44,
              paddingVertical: spacing.xs,
              paddingHorizontal: spacing.md,
              borderRadius: radii.full,
              borderWidth: 1,
              borderColor: hairline,
              backgroundColor: colors.surfaceContainerLow,
            }}
          />
        </View>
      ) : null}

      <Animated.FlatList
        data={entries}
        keyExtractor={(item) => String(item.anilistId)}
        renderItem={renderItem}
        numColumns={layout === 'grid' ? columns : 1}
        key={`${layout}:${columns}`}
        // Row-level gap rather than a per-item marginRight computed from the
        // index: the same pattern search results and the season browser use,
        // and it does not leave a trailing margin on a partial last row.
        columnWrapperStyle={
          layout === 'grid' ? { gap: gutter, marginBottom: spacing.lg } : undefined
        }
        onScroll={onScroll}
        scrollEventThrottle={16}
        onRefresh={() => void sync()}
        // Bound to the real sync state. Hardcoding false meant the spinner
        // snapped straight back and a pull looked like it had done nothing.
        refreshing={syncing}
        contentContainerStyle={{
          paddingHorizontal: spacing.gutter,
          paddingBottom: clearance,
          paddingTop: spacing.xs,
        }}
        ListHeaderComponent={<SyncBanner />}
        ListEmptyComponent={
          filtered ? (
            <EmptyState
              icon="funnel-outline"
              title="Nothing matches"
              message={`No titles in ${STATUS_LABELS[view.status].toLowerCase()} match what you are filtering by.`}
              actionLabel="Clear filters"
              onAction={() => {
                view.clearFilters();
                setSearchOpen(false);
              }}
            />
          ) : (
            <EmptyState
              icon="albums-outline"
              title={`Nothing in ${STATUS_LABELS[view.status].toLowerCase()}`}
              message={
                view.status === 'WATCHING'
                  ? 'Add a series here and it lands on your home screen with a plus button.'
                  : 'Move titles into this list from any detail screen.'
              }
              actionLabel="Find something"
              onAction={() => router.push('/search')}
            />
          )
        }
        removeClippedSubviews
        initialNumToRender={8}
        windowSize={9}
      />

      <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)} title="Sort and filter">
        <Text variant="mono" colour="onSurfaceVariant" uppercase>
          Sort by
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => {
            const active = view.sort === key;
            return (
              <Chip
                key={key}
                label={active ? `${SORT_LABELS[key]} ${view.descending ? '↓' : '↑'}` : SORT_LABELS[key]}
                selected={active}
                nativeFeedback
                haptic={false}
                accessibilityLabel={
                  active
                    ? `${SORT_LABELS[key]}, ${view.descending ? 'descending' : 'ascending'}. Tap to reverse.`
                    : `Sort by ${SORT_LABELS[key]}`
                }
                // Tapping the active sort reverses it, the same gesture the
                // search screen uses, so direction needs no control of its own.
                onPress={() => (active ? view.toggleDirection() : view.setSort(key))}
              />
            );
          })}
        </View>

        <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginTop: spacing.lg }}>
          Type
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {([null, 'ANIME', 'MANGA'] as const).map((value) => (
            <Chip
              key={value ?? 'all'}
              label={value === null ? 'All' : value === 'ANIME' ? 'Anime' : 'Manga'}
              selected={view.mediaType === value}
              nativeFeedback
              haptic={false}
              onPress={() => view.setMediaType(value as MediaType | null)}
            />
          ))}
        </View>

        {lists.length > 0 ? (
          <>
            <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginTop: spacing.lg }}>
              Custom lists
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
              <Chip label="All" selected={view.listId === null} nativeFeedback haptic={false} onPress={() => view.setListId(null)} />
              {lists.map((list) => (
                <Chip
                  key={list.id}
                  label={list.name}
                  selected={view.listId === list.id}
                  nativeFeedback
                  haptic={false}
                  onPress={() => view.setListId(view.listId === list.id ? null : list.id)}
                />
              ))}
            </View>
          </>
        ) : null}

        {genres.length > 0 ? (
          <>
            <Text variant="mono" colour="onSurfaceVariant" uppercase style={{ marginTop: spacing.lg }}>
              Genre
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
              <Chip label="Any" selected={view.genre === null} nativeFeedback haptic={false} onPress={() => view.setGenre(null)} />
              {genres.map((genre) => (
                <Chip
                  key={genre}
                  label={genre}
                  compact
                  selected={view.genre === genre}
                  nativeFeedback
                  haptic={false}
                  onPress={() => view.setGenre(view.genre === genre ? null : genre)}
                />
              ))}
            </View>
          </>
        ) : null}

        {filtered ? (
          <Pressable
            onPress={() => {
              view.clearFilters();
              setSearchOpen(false);
              setOptionsOpen(false);
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear every filter"
            style={{ paddingVertical: spacing.md, marginTop: spacing.md }}
          >
            <Text variant="mono" colour={colors.primary} uppercase>
              Clear filters
            </Text>
          </Pressable>
        ) : null}
      </Sheet>

    </Screen>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  active = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{
        width: 40,
        height: 40,
        borderRadius: radii.full,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: spacing.sm,
        backgroundColor: active ? colors.inverseSurface : colors.surfaceContainerLow,
        borderWidth: 1,
        borderColor: active ? colors.inverseSurface : colors.surfaceContainerHighest,
      }}
    >
      <Ionicons name={icon} size={18} color={active ? colors.inverseOnSurface : colors.onSurface} />
    </Pressable>
  );
}

const toolbarRowStyle = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  paddingHorizontal: spacing.gutter,
  marginBottom: spacing.md,
};

function trackedLabel(count: number): string {
  return `${count} ${count === 1 ? 'title' : 'titles'} tracked`;
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
