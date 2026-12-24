import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import { describeError } from '@/api/errors';
import { SEARCH_DEBOUNCE_MS, useDebounced, useGenres, useMediaTags, useStudioSearch } from '@/api/hooks';
import { Enter } from '@/motion';
import { useSettingsStore } from '@/stores/settingsStore';
import { radii, spacing } from '@/theme/tokens';
import { BlockLoader } from '@/fx/BlockLoader';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Chip, ChipGroup, TriChip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { Glyph } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import {
  ANIME_FORMATS,
  CHAPTER_PRESETS,
  COUNTRIES,
  DURATION_PRESETS,
  EMPTY_FILTERS,
  EPISODE_PRESETS,
  GROUP_DEFAULTS,
  MANGA_FORMATS,
  SCORE_PRESETS,
  SEASONS,
  SORTS,
  SOURCES,
  STATUSES,
  TAG_RANK_PRESETS,
  cycleTriState,
  flipSortDirection,
  isDescending,
  sortMatches,
  summariseGroup,
  triStateOf,
  type FilterGroup,
  type LibraryScope,
  type SearchFilters,
} from './filters';

// AniList's GenreCollection, kept as a fallback so the picker works while the
// live collection loads. Remote additions merge in automatically.
const KNOWN_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Hentai',
  'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological',
  'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller',
];

const LIBRARY_SCOPES: { value: LibraryScope; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'not-in-library', label: 'Not in my library' },
  { value: 'in-library', label: 'In my library' },
];

/** Most-reached-for first. `resting` is what an untouched row reads. */
const GROUPS: Array<{ id: FilterGroup; label: string; resting: string }> = [
  { id: 'genres', label: 'Genres', resting: 'Any' },
  { id: 'themes', label: 'Themes', resting: 'Any' },
  { id: 'format', label: 'Format', resting: 'Any' },
  { id: 'status', label: 'Status', resting: 'Any' },
  { id: 'date', label: 'Year and season', resting: 'Any' },
  { id: 'score', label: 'Minimum score', resting: 'Any' },
  { id: 'length', label: 'Length', resting: 'Any' },
  { id: 'origin', label: 'Source and country', resting: 'Any' },
  { id: 'studio', label: 'Studio', resting: 'Any' },
  { id: 'library', label: 'My library', resting: 'Everything' },
  { id: 'sort', label: 'Sort by', resting: 'Best match' },
];

/** Matches past this are noise: typing another letter beats scrolling them. */
const MAX_TAG_MATCHES = 60;

/** "Theme-Arts-Music" reads as "Arts: Music". We already said these are themes. */
function categoryLabel(category: string): string {
  return category.replace(/^Theme-/, '').replace(/-/g, ': ');
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/**
 * Every filter as one row that says what it is set to. A row opens a sheet with
 * its own options and nothing else, so the page itself stays one screen long
 * however many options there are.
 */
export function FilterPanel({ filters, onChange, onStudio }: {
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
  /** Choosing a studio replaces the whole search, so the screen handles it. */
  onStudio: (filters: SearchFilters) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<FilterGroup | null>(null);
  const close = useCallback(() => setOpen(null), []);

  return (
    <>
      <View style={{ paddingHorizontal: spacing.gutter }}>
        <View style={{ borderRadius: radii.xl, backgroundColor: colors.surfaceContainerLow, paddingVertical: 4 }}>
          {GROUPS.map(({ id, label, resting }, index) => {
            // AniList can sort a studio's titles but not filter them.
            const paused = filters.studio !== null && id !== 'studio' && id !== 'sort';
            const summary = summariseGroup(filters, id);
            const changed = summary !== null && !(id === 'sort' && summary === resting);
            return (
              <Enter key={id} index={index} step={30} from="right">
              <Pressable
                disabled={paused}
                onPress={() => {
                  Keyboard.dismiss();
                  setOpen(id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${summary ?? resting}`}
                accessibilityHint={paused ? 'Not available while a studio is chosen' : 'Opens the options'}
                accessibilityState={{ disabled: paused }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 46,
                  paddingHorizontal: 16,
                  opacity: paused ? 0.4 : pressed ? 0.6 : 1,
                })}
              >
                <Text variant="row">{label}</Text>
                <Text
                  variant={changed ? 'label' : 'small'}
                  colour={changed ? 'onSurface' : 'onSurfaceVariant'}
                  align="right"
                  numberOfLines={1}
                  style={{ flex: 1 }}
                >
                  {summary ?? resting}
                </Text>
                <Glyph name="chevron" size={16} color={colors.onSurfaceVariant} />
              </Pressable>
              </Enter>
            );
          })}
        </View>
      </View>
      {open ? (
        <GroupSheet
          key={open}
          group={open}
          filters={filters}
          onChange={onChange}
          onStudio={onStudio}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function GroupSheet({ group, filters, onChange, onStudio, onClose }: {
  group: FilterGroup;
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
  onStudio: (filters: SearchFilters) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const title = GROUPS.find((item) => item.id === group)?.label ?? '';
  const searchable = group === 'themes' || group === 'studio';
  const summary = summariseGroup(filters, group);
  const resettable = summary !== null && !(group === 'sort' && summary === 'Best match');

  return (
    <Sheet
      visible
      onClose={onClose}
      title={title}
      tall={searchable}
      header={
        searchable ? (
          <Field
            icon="search"
            value={text}
            onChangeText={setText}
            onClear={() => setText('')}
            autoCorrect={false}
            onSheet
            placeholder={group === 'themes' ? 'Find a theme, like time loop' : 'Find a studio, like MAPPA'}
            accessibilityLabel={group === 'themes' ? 'Find a theme' : 'Find a studio'}
            style={{ marginBottom: 14 }}
          />
        ) : undefined
      }
      footer={(dismiss) => (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {resettable ? (
            <Button label="Reset" variant="secondary" onPress={() => onChange(GROUP_DEFAULTS[group])} style={{ flex: 1 }} />
          ) : null}
          <Button label="Done" onPress={dismiss} style={{ flex: 1 }} />
        </View>
      )}
    >
      {group === 'genres' ? <Genres filters={filters} onChange={onChange} /> : null}
      {group === 'themes' ? <Themes filters={filters} onChange={onChange} needle={text} /> : null}
      {group === 'studio' ? (
        <Studio
          filters={filters}
          needle={text}
          onPick={(studio) => {
            onStudio({ ...EMPTY_FILTERS, type: filters.type, studio, sort: ['POPULARITY_DESC'] });
            onClose();
          }}
        />
      ) : null}
      {!searchable && group !== 'genres' ? <Plain group={group} filters={filters} onChange={onChange} /> : null}
    </Sheet>
  );
}

interface OptionProps {
  filters: SearchFilters;
  onChange: (patch: Partial<SearchFilters>) => void;
}

const TRI_HINT = 'Tap once to include, twice to leave out.';

function Genres({ filters, onChange }: OptionProps) {
  const showAdult = useSettingsStore((state) => state.settings.showAdult);
  const { data } = useGenres();
  const genres = useMemo(() => {
    const merged = Array.from(new Set([...KNOWN_GENRES, ...(data ?? [])]));
    return showAdult ? merged : merged.filter((item) => item !== 'Hentai');
  }, [data, showAdult]);

  return (
    <View style={{ gap: 12 }}>
      <Text variant="small" colour="onSurfaceVariant">{TRI_HINT}</Text>
      <ChipGroup>
        {genres.map((item) => (
          <TriChip
            key={item}
            onSheet
            label={item}
            state={triStateOf(item, filters.genres, filters.excludedGenres)}
            onPress={() => {
              const next = cycleTriState(item, filters.genres, filters.excludedGenres);
              onChange({ genres: next.included, excludedGenres: next.excluded });
            }}
          />
        ))}
      </ChipGroup>
    </View>
  );
}

/** AniList's 400-odd tags: browse one category at a time, or search them all. */
function Themes({ filters, onChange, needle }: OptionProps & { needle: string }) {
  const { colors } = useTheme();
  const { data, isLoading } = useMediaTags();
  const [category, setCategory] = useState<string | null>(null);
  const query = needle.trim().toLowerCase();

  const categories = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const tag of data ?? []) {
      const key = tag.category ?? 'Other';
      grouped.set(key, [...(grouped.get(key) ?? []), tag.name]);
    }
    return Array.from(grouped, ([key, tags]) => ({ name: categoryLabel(key), tags: tags.sort() }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);
  const matches = useMemo(
    () => (query ? (data ?? []).map((tag) => tag.name).filter((name) => name.toLowerCase().includes(query)).sort() : []),
    [data, query],
  );
  const chosen = [...filters.tags, ...filters.excludedTags];

  const chip = (name: string) => (
    <TriChip
      key={name}
      onSheet
      label={name}
      state={triStateOf(name, filters.tags, filters.excludedTags)}
      onPress={() => {
        const next = cycleTriState(name, filters.tags, filters.excludedTags);
        onChange({ tags: next.included, excludedTags: next.excluded });
      }}
    />
  );

  if (isLoading) return <BlockLoader style={{ marginTop: 20 }} />;

  if (query) {
    if (matches.length === 0) {
      return <Text variant="body" colour="onSurfaceVariant">{`No themes match “${needle.trim()}”.`}</Text>;
    }
    return (
      <View style={{ gap: 12 }}>
        <ChipGroup>{matches.slice(0, MAX_TAG_MATCHES).map(chip)}</ChipGroup>
        {matches.length > MAX_TAG_MATCHES ? (
          <Text variant="small" colour="onSurfaceVariant">
            {`${matches.length - MAX_TAG_MATCHES} more. Keep typing to narrow it down.`}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text variant="small" colour="onSurfaceVariant">{TRI_HINT}</Text>
      {chosen.length > 0 ? <ChipGroup>{chosen.map(chip)}</ChipGroup> : null}
      {filters.tags.length > 0 ? (
        <Options title="How strongly it has to fit">
          <Chip label="Any" onSheet selected={filters.minimumTagRank === null} onPress={() => onChange({ minimumTagRank: null })} />
          {TAG_RANK_PRESETS.map((option) => (
            <Chip
              key={option.value}
              onSheet
              label={option.label}
              selected={filters.minimumTagRank === option.value}
              onPress={() => onChange({ minimumTagRank: option.value })}
            />
          ))}
        </Options>
      ) : null}
      <View>
        {categories.map(({ name, tags }) => {
          const expanded = category === name;
          return (
            <View key={name}>
              <Pressable
                onPress={() => setCategory(expanded ? null : name)}
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${tags.length} themes`}
                accessibilityState={{ expanded }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 46,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Text variant="row" style={{ flex: 1 }}>{name}</Text>
                <Text variant="small" colour="onSurfaceVariant">{tags.length}</Text>
                <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
                  <Glyph name="chevron" size={16} color={colors.onSurfaceVariant} />
                </View>
              </Pressable>
              {expanded ? <ChipGroup style={{ paddingBottom: 12 }}>{tags.map(chip)}</ChipGroup> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Studio({ filters, needle, onPick }: {
  filters: SearchFilters;
  needle: string;
  onPick: (studio: NonNullable<SearchFilters['studio']>) => void;
}) {
  const { colors } = useTheme();
  const settled = useDebounced(needle, SEARCH_DEBOUNCE_MS);
  const results = useStudioSearch(settled);
  const ready = settled.trim().length >= 2;

  return (
    <View style={{ gap: 12 }}>
      {filters.studio ? <ChipGroup><Chip label={filters.studio.name} onSheet selected /></ChipGroup> : null}
      <Text variant="small" colour="onSurfaceVariant">
        Shows everything a studio has made. AniList can’t combine a studio with other filters, so those pause.
      </Text>
      {!ready ? null : results.isLoading ? (
        <BlockLoader />
      ) : results.isError ? (
        <Text variant="body" colour="onSurfaceVariant">{describeError(results.error).detail}</Text>
      ) : (results.data?.length ?? 0) === 0 ? (
        <Text variant="body" colour="onSurfaceVariant">{`No studios match “${settled.trim()}”.`}</Text>
      ) : (
        <ChipGroup>
          {(results.data ?? []).map((item) => (
            <Chip key={item.id} label={item.name} onSheet onPress={() => onPick(item)} />
          ))}
        </ChipGroup>
      )}
    </View>
  );
}

/** The groups that are only a handful of chips. */
function Plain({ group, filters, onChange }: OptionProps & { group: FilterGroup }) {
  const isManga = filters.type === 'MANGA';
  switch (group) {
    case 'format':
      return (
        <ChipGroup>
          {(isManga ? MANGA_FORMATS : ANIME_FORMATS).map((option) => (
            <Chip
              key={option.value}
              onSheet
              label={option.label}
              selected={filters.formats.includes(option.value)}
              onPress={() => onChange({ formats: toggle(filters.formats, option.value) })}
            />
          ))}
        </ChipGroup>
      );
    case 'status':
      return (
        <ChipGroup>
          {STATUSES.map((option) => (
            <Chip
              key={option.value}
              onSheet
              label={option.label}
              selected={filters.statuses.includes(option.value)}
              onPress={() => onChange({ statuses: toggle(filters.statuses, option.value) })}
            />
          ))}
        </ChipGroup>
      );
    case 'date':
      return (
        <View style={{ gap: 18 }}>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <YearField label="From" value={filters.yearFrom} onChange={(yearFrom) => onChange({ yearFrom })} />
              <YearField label="To" value={filters.yearTo} onChange={(yearTo) => onChange({ yearTo })} />
            </View>
            <Text variant="small" colour="onSurfaceVariant">Leave one side empty for no limit.</Text>
          </View>
          {isManga ? null : (
            <Options title="Season">
              {SEASONS.map((option) => (
                <Chip
                  key={option.value}
                  onSheet
                  label={option.label}
                  selected={filters.season === option.value}
                  onPress={() => onChange({ season: filters.season === option.value ? null : option.value })}
                />
              ))}
            </Options>
          )}
        </View>
      );
    case 'score':
      return (
        <ChipGroup>
          <Chip label="Any" onSheet selected={filters.minScore === null} onPress={() => onChange({ minScore: null })} />
          {SCORE_PRESETS.map((option) => (
            <Chip
              key={option.value}
              onSheet
              label={option.label}
              selected={filters.minScore === option.value}
              onPress={() => onChange({ minScore: option.value })}
            />
          ))}
        </ChipGroup>
      );
    case 'length':
      return (
        <View style={{ gap: 18 }}>
          <Options title={isManga ? 'Chapters' : 'Episodes'}>
            <Chip
              label="Any"
              onSheet
              selected={filters.minEpisodes === null && filters.maxEpisodes === null}
              onPress={() => onChange({ minEpisodes: null, maxEpisodes: null })}
            />
            {(isManga ? CHAPTER_PRESETS : EPISODE_PRESETS).map((option) => (
              <Chip
                key={option.label}
                onSheet
                label={option.label}
                selected={filters.minEpisodes === option.min && filters.maxEpisodes === option.max}
                onPress={() => onChange({ minEpisodes: option.min, maxEpisodes: option.max })}
              />
            ))}
          </Options>
          {isManga ? null : (
            <Options title="Episode length">
              <Chip label="Any" onSheet selected={filters.maxDuration === null} onPress={() => onChange({ maxDuration: null })} />
              {DURATION_PRESETS.map((option) => (
                <Chip
                  key={option.value}
                  onSheet
                  label={option.label}
                  selected={filters.maxDuration === option.value}
                  onPress={() => onChange({ maxDuration: option.value })}
                />
              ))}
            </Options>
          )}
        </View>
      );
    case 'origin':
      return (
        <View style={{ gap: 18 }}>
          <Options title="Based on">
            {SOURCES.map((option) => (
              <Chip
                key={option.value}
                onSheet
                label={option.label}
                selected={filters.sources.includes(option.value)}
                onPress={() => onChange({ sources: toggle(filters.sources, option.value) })}
              />
            ))}
          </Options>
          <Options title="Country">
            <Chip
              label="Any"
              onSheet
              selected={filters.countryOfOrigin === null}
              onPress={() => onChange({ countryOfOrigin: null })}
            />
            {COUNTRIES.map((option) => (
              <Chip
                key={option.value}
                onSheet
                label={option.label}
                selected={filters.countryOfOrigin === option.value}
                onPress={() => onChange({ countryOfOrigin: option.value })}
              />
            ))}
          </Options>
        </View>
      );
    case 'library':
      return (
        <ChipGroup>
          {LIBRARY_SCOPES.map((option) => (
            <Chip
              key={option.value}
              onSheet
              label={option.label}
              selected={filters.libraryScope === option.value}
              onPress={() => onChange({ libraryScope: option.value })}
            />
          ))}
        </ChipGroup>
      );
    case 'sort':
      return (
        <View style={{ gap: 12 }}>
          <ChipGroup>
            {SORTS.filter((option) => !(option.requiresQuery && filters.studio)).map((option) => {
              const active = sortMatches(filters.sort, option);
              const descending = isDescending(filters.sort);
              const reversible = active && option.directional;
              return (
                <Chip
                  key={option.label}
                  onSheet
                  label={reversible ? `${option.label} ${descending ? '↓' : '↑'}` : option.label}
                  selected={active}
                  accessibilityLabel={
                    reversible
                      ? `${option.label}, ${descending ? 'descending' : 'ascending'}. Tap to reverse.`
                      : option.label
                  }
                  onPress={() => onChange({ sort: reversible ? flipSortDirection(filters.sort) : [...option.value] })}
                />
              );
            })}
          </ChipGroup>
          <Text variant="small" colour="onSurfaceVariant">Tap the chosen one again to reverse it.</Text>
        </View>
      );
    default:
      return null;
  }
}

function Options({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="row">{title}</Text>
      <ChipGroup>{children}</ChipGroup>
    </View>
  );
}

function YearField({ label, value, onChange }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [text, setText] = useState(value ? String(value) : '');
  // Follows a Reset, but not our own null while a year is half typed.
  useEffect(() => {
    setText((current) => (value ? String(value) : /^\d{4}$/.test(current) ? '' : current));
  }, [value]);

  return (
    <Field
      label={label}
      value={text}
      onChangeText={(next) => {
        const digits = next.replace(/\D/g, '').slice(0, 4);
        setText(digits);
        // Only commit a plausible year, so typing "2" does not filter to year 2.
        onChange(/^\d{4}$/.test(digits) && Number(digits) > 1900 ? Number(digits) : null);
      }}
      onSheet
      placeholder="Any"
      keyboardType="number-pad"
      maxLength={4}
      accessibilityLabel={`${label} year`}
      style={{ flex: 1 }}
    />
  );
}
