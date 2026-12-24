import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
// The themed Input forwards its ref to the underlying TextInput.
import type { TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SEARCH_DEBOUNCE_MS, useDebounced, useSearchPreview } from '@/api/hooks';
import { describeError } from '@/api/errors';
import { readJson, writeJson } from '@/api/kv';
import { resolveTitle } from '@/data/titles';
import { formatLabel } from '@/data/transforms';
import { FilterPanel } from '@/features/search/FilterPanel';
import {
  EMPTY_FILTERS,
  countActiveFilters,
  deleteSavedSearch,
  describeFilters,
  listSavedSearches,
  loadDraft,
  saveDraft,
  saveSearch,
  type SavedSearch,
  type SearchFilters,
} from '@/features/search/filters';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { BlockLoader } from '@/fx/BlockLoader';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, IconButton } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Collapsible } from '@/ui/Collapsible';
import { Cover } from '@/ui/Cover';
import { Field } from '@/ui/Field';
import { SectionHeader } from '@/ui/Header';
import { Glyph } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

/**
 * F-01. This screen builds a query plus a filter set; results render on
 * /search-results once the user commits. The filter set lives in one
 * serialisable object (see features/search/filters) so it survives leaving the
 * screen, can be saved by name, and reaches the results screen whole.
 */

const RECENT_KEY = 'search:recent';
const MAX_RECENT = 8;

export default function SearchScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);
  const titleLanguage = useSettingsStore((state) => state.settings.titleLanguage);

  const restored = useRef(loadDraft()).current;
  const [query, setQuery] = useState(restored?.query ?? '');
  const [filters, setFilters] = useState<SearchFilters>(restored?.filters ?? EMPTY_FILTERS);
  const [recent, setRecent] = useState<string[]>(() => readJson<string[]>(RECENT_KEY) ?? []);
  const [saved, setSaved] = useState<SavedSearch[]>(() => listSavedSearches());

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');

  const debounced = useDebounced(query, SEARCH_DEBOUNCE_MS);
  const preview = useSearchPreview(filters.studio ? '' : debounced, filters.type);

  const patch = useCallback((next: Partial<SearchFilters>) => {
    setFilters((previous) => ({ ...previous, ...next }));
  }, []);

  // Persist on every change so backing out of the screen never loses the set.
  useEffect(() => {
    saveDraft(query, filters);
  }, [query, filters]);

  // Someone who came for the filters does not want a keyboard over them.
  const { filters: forFilters } = useLocalSearchParams<{ filters?: string }>();
  useEffect(() => {
    if (forFilters) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 260);
    return () => clearTimeout(timer);
  }, [forFilters]);

  const pills = useMemo(() => describeFilters(filters), [filters]);
  const filterCount = countActiveFilters(filters);

  const canSearch = Boolean(filters.studio) || debounced.trim().length > 0 || filterCount > 0;
  const showPreview = !filters.studio && debounced.trim().length >= 2;
  const showIdle = !showPreview && debounced.trim().length === 0 && filterCount === 0;

  const remember = useCallback((term: string) => {
    const trimmed = term.trim();
    if (trimmed.length < 2) return;
    setRecent((previous) => {
      const next = [trimmed, ...previous.filter((item) => item !== trimmed)].slice(0, MAX_RECENT);
      writeJson(RECENT_KEY, next);
      return next;
    });
  }, []);

  const runSearch = (overrideQuery?: string, overrideFilters?: SearchFilters) => {
    const finalQuery = overrideQuery ?? query;
    const finalFilters = overrideFilters ?? filters;
    remember(finalQuery);
    router.push({
      pathname: '/search-results',
      params: { q: finalQuery.trim(), filters: JSON.stringify(finalFilters) },
    });
  };

  /*
   * A sheet rather than Alert.prompt, which does not exist on Android and would
   * have left the primary platform unable to name anything it saves.
   */
  const openSaveSheet = () => {
    setSaveName(query.trim() || pills.slice(0, 2).map((pill) => pill.label).join(' + ') || 'Filter set');
    setSaveOpen(true);
  };

  const commitSave = () => {
    const name = saveName.trim();
    if (!name) return;
    setSaved(saveSearch(name, query, filters));
    setSaveOpen(false);
    toast.show(`Saved as "${name}"`, 'success');
  };

  const panel = (
    <FilterPanel
      filters={filters}
      onChange={patch}
      onStudio={(next) => {
        setFilters(next);
        setQuery('');
      }}
    />
  );

  return (
    <Screen>
      {/* Keeps the Search button and the last match above the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {/* Query row */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingTop: insets.top + 6,
          paddingHorizontal: spacing.gutter,
          paddingBottom: 14,
        }}
      >
        <IconButton icon="back" accessibilityLabel="Leave search" onPress={() => router.back()} />
        <Field
          ref={inputRef}
          icon="search"
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery('')}
          onSubmitEditing={() => runSearch()}
          editable={!filters.studio}
          placeholder={filters.studio ? 'Clear the studio to search titles' : 'Search anime and manga'}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search titles"
          style={{ flex: 1, opacity: filters.studio ? 0.5 : 1 }}
        />
      </View>

      {/* Type + save */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: spacing.gutter,
        }}
      >
        {/* Formats and the count buckets differ per type, so both reset on switch. */}
        <Chip
          label="Anime"
          selected={filters.type === 'ANIME'}
          onPress={() =>
            patch({ type: 'ANIME', formats: [], minEpisodes: null, maxEpisodes: null })
          }
        />
        <Chip
          label="Manga"
          selected={filters.type === 'MANGA'}
          onPress={() =>
            patch({
              type: 'MANGA',
              formats: [],
              minEpisodes: null,
              maxEpisodes: null,
              maxDuration: null,
              season: null,
            })
          }
        />
        <View style={{ flex: 1 }} />
        {canSearch ? (
          <Pressable
            onPress={openSaveSheet}
            hitSlop={12}
            accessibilityRole="button"
          >
            <Text variant="label">Save search</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={{ flex: 1, marginTop: 14 }}
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        // The first scroll puts the keyboard away instead of scrolling behind it.
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {showPreview ? (
          <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 4, gap: 14 }}>
            <SectionHeader title="Top matches" inset={false} />
            {preview.isLoading ? (
              <BlockLoader />
            ) : preview.isError ? (
              // A failed lookup is not an empty one: say it was the connection or
              // the rate limit, not that the title does not exist.
              <Text variant="body" colour="onSurfaceVariant">{describeError(preview.error).detail}</Text>
            ) : (preview.data?.items.length ?? 0) === 0 ? (
              <Text variant="body" colour="onSurfaceVariant">No quick matches. Press Search for everything.</Text>
            ) : (
              (preview.data?.items ?? []).slice(0, 5).map((item) => {
                const matchTitle = resolveTitle(item.title, titleLanguage);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      remember(query);
                      router.push({ pathname: '/title/[id]', params: { id: String(item.id) } });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={matchTitle}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 14,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Cover uri={item.coverImage?.large ?? null} width={48} height={68} radius={radii.DEFAULT} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="row" numberOfLines={1}>{matchTitle}</Text>
                      <Text variant="small" colour="onSurfaceVariant">
                        {[formatLabel(item.format), item.seasonYear].filter(Boolean).join(', ')}
                      </Text>
                    </View>
                    <Glyph name="chevron" size={18} color={colors.onSurfaceVariant} />
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        {/* Typing a title is about the matches, so the filters fold to one row. */}
        {showPreview ? (
          <View style={{ paddingTop: 24 }}>
            <Collapsible title="Filters" badge={filterCount} hint="Genres, format, year, sort">
              <View style={{ paddingTop: 10 }}>{panel}</View>
            </Collapsible>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <SectionHeader
              title="Filters"
              actionLabel={filterCount > 0 ? 'Clear all' : undefined}
              onAction={() => setFilters({ ...EMPTY_FILTERS, type: filters.type })}
            />
            {panel}
          </View>
        )}

        {showIdle && recent.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 28, gap: 14 }}>
            <SectionHeader
              title="Recent searches"
              actionLabel="Clear"
              onAction={() => {
                setRecent([]);
                writeJson(RECENT_KEY, []);
              }}
              inset={false}
            />
            <ChipGroup>
              {recent.map((term) => (
                <Chip
                  key={term}
                  label={term}
                  onPress={() => {
                    setQuery(term);
                    runSearch(term);
                  }}
                />
              ))}
            </ChipGroup>
          </View>
        ) : null}

        {saved.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 28, gap: 14 }}>
            <SectionHeader title="Saved searches" inset={false} />
            <ChipGroup>
              {saved.map((entry) => (
                <SavedChip
                  key={entry.id}
                  name={entry.name}
                  onRun={() => {
                    setQuery(entry.query);
                    setFilters(entry.filters);
                    runSearch(entry.query, entry.filters);
                  }}
                  onRemove={() => {
                    setSaved(deleteSavedSearch(entry.id));
                    toast.show(`Removed “${entry.name}”`);
                  }}
                />
              ))}
            </ChipGroup>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: spacing.gutter,
          paddingTop: 14,
          paddingBottom: Math.max(insets.bottom + 14, 30),
          backgroundColor: colors.surfaceContainerLow,
        }}
      >
        <Button
          label={
            filterCount > 0
              ? `Search with ${filterCount} ${filterCount === 1 ? 'filter' : 'filters'}`
              : 'Search'
          }
          accessibilityHint={canSearch ? undefined : 'Type a title or pick a filter first'}
          onPress={() => runSearch()}
          disabled={!canSearch}
          fullWidth
        />
      </View>

      </KeyboardAvoidingView>

      <Sheet visible={saveOpen} onClose={() => setSaveOpen(false)} title="Save this search">
        <View style={{ gap: 14 }}>
          <Text variant="body" colour="onSurfaceVariant">
            It keeps the title and every filter, ready to run again.
          </Text>
          <Field
            label="Name"
            value={saveName}
            onChangeText={setSaveName}
            onSubmitEditing={commitSave}
            returnKeyType="done"
            autoFocus
            maxLength={40}
            onSheet
          />
          <Button label="Save search" onPress={commitSave} disabled={!saveName.trim()} fullWidth />
        </View>
      </Sheet>
    </Screen>
  );
}

/* -------------------------------- helpers -------------------------------- */

/** Two targets in one chip: the name runs it, the cross forgets it. */
function SavedChip({ name, onRun, onRemove }: { name: string; onRun: () => void; onRemove: () => void }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: radii.md,
        backgroundColor: colors.surfaceContainerLow,
      }}
    >
      <Pressable
        onPress={onRun}
        accessibilityRole="button"
        accessibilityLabel={`Run saved search ${name}`}
        style={{ paddingLeft: 14, paddingRight: 6, paddingVertical: 11 }}
      >
        <Text variant="label">{name}</Text>
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Remove saved search ${name}`}
        style={{ paddingRight: 14, paddingVertical: 12 }}
      >
        <Glyph name="close" size={14} color={colors.onSurfaceVariant} />
      </Pressable>
    </View>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
