import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
// The themed Input forwards its ref to the underlying TextInput.
import type { TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { STATUS_LABELS, STATUS_ORDER } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import { ScorePicker } from '@/features/entry/ScorePicker';
import { useProgressActions } from '@/features/progress/useProgressActions';
import { totalUnits, unitNoun, useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDate, parseIsoDay, toIsoDay } from '@/utils/time';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Button, IconButton } from '@/ui/Button';
import { Chip, ChipGroup } from '@/ui/Chip';
import { Collapsible } from '@/ui/Collapsible';
import { Cover } from '@/ui/Cover';
import { EpisodeCounter } from '@/ui/Incrementer';
import { MetaRow, ToggleRow } from '@/ui/Row';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/**
 * The edit sheet: state, progress, score, notes, rewatches, dates, custom lists
 * and the per-title airing toggle. Everything writes through immediately -
 * there is no Save button to forget, and the undo toast covers mistakes.
 */
export default function EditEntryScreen() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const anilistId = Number(id);
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const entry = useLibraryStore((state) => state.entries[String(anilistId)] ?? null);
  const lists = useLibraryStore((state) => state.lists);
  const update = useLibraryStore((state) => state.update);
  const restore = useLibraryStore((state) => state.restore);
  const setStatus = useLibraryStore((state) => state.setStatus);
  const setScore = useLibraryStore((state) => state.setScore);
  const toggleListMembership = useLibraryStore((state) => state.toggleListMembership);
  const { logEpisode, setEpisode, logMany } = useProgressActions();

  const settings = useSettingsStore((state) => state.settings);
  const notesRef = useRef<TextInput>(null);
  const [notes, setNotes] = useState(entry?.notes ?? '');
  /*
   * Which entry the `notes` state currently belongs to.
   *
   * Opening this screen from a cold start deep link mounts it before the
   * library has hydrated, so `entry` is null and `notes` seeds to ''. Once the
   * entry arrives the debounce below sees '' !== the real note and saves the
   * empty string over it. Seeding is therefore tracked explicitly rather than
   * assumed to have happened at mount.
   */
  const notesOwner = useRef<number | null>(entry ? anilistId : null);

  useEffect(() => {
    if (!entry) return;
    if (notesOwner.current === anilistId) return;
    notesOwner.current = anilistId;
    setNotes(entry.notes);
  }, [entry, anilistId]);

  useEffect(() => {
    if (focus === 'notes') setTimeout(() => notesRef.current?.focus(), 300);
  }, [focus]);

  // Notes are debounced so a long note is not one write per keystroke.
  useEffect(() => {
    if (!entry || notesOwner.current !== anilistId) return;
    if (notes === entry.notes) return;
    const timer = setTimeout(() => update(anilistId, { notes }), 500);
    return () => clearTimeout(timer);
  }, [notes, entry, anilistId, update]);

  // Closing the sheet inside that half second must not lose the last words.
  const unsaved = useRef<string | null>(null);
  unsaved.current = entry && notesOwner.current === anilistId && notes !== entry.notes ? notes : null;
  useEffect(() => () => {
    if (unsaved.current !== null) update(anilistId, { notes: unsaved.current });
  }, [anilistId, update]);

  if (!entry) {
    return (
      <Screen>
        <View style={{ paddingTop: insets.top }}>
          <EmptyState
            title="Not in your library"
            message="Add this title first, then you can edit its entry."
            actionLabel="Go back"
            onAction={() => router.back()}
          />
        </View>
      </Screen>
    );
  }

  const title = resolveTitle(entry.snapshot.title, settings.titleLanguage);
  const total = totalUnits(entry);
  const noun = unitNoun(entry, true);
  const verb = entry.mediaType === 'MANGA' ? 'read' : 'watched';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: insets.top + 6, paddingBottom: 10, paddingHorizontal: spacing.gutter }}>
        <Cover uri={entry.snapshot.coverImage} width={56} height={80} radius={radii.DEFAULT} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="section" numberOfLines={2}>{title}</Text>
          <Text variant="small" colour="onSurfaceVariant">{STATUS_LABELS[entry.status]}</Text>
        </View>
        <IconButton icon="close" accessibilityLabel="Close" onPress={() => router.back()} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 20, gap: 16 }}>
          <EpisodeCounter
            progress={entry.progress}
            total={total}
            unit={noun}
            width={width - spacing.gutter * 2}
            onIncrement={() => logEpisode(anilistId)}
            onDecrement={() => setEpisode(anilistId, entry.progress - 1)}
          />
          {total && entry.progress < total ? (
            <Pressable
              onPress={() => logMany(anilistId, { kind: 'finish' })}
              hitSlop={12}
              accessibilityRole="button"
              style={{ alignSelf: 'flex-start' }}
            >
              <Text variant="label">{`Mark all ${total} ${verb}`}</Text>
            </Pressable>
          ) : null}
        </View>

        <Section title="List">
          <ChipGroup>
            {STATUS_ORDER.map((status) => (
              <Chip
                key={status}
                label={STATUS_LABELS[status]}
                selected={entry.status === status}
                onPress={() => {
                  if (entry.status === status) return;
                  setStatus(anilistId, status);
                  toast.undo(`Moved to ${STATUS_LABELS[status].toLowerCase()}`, () => restore(entry));
                }}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Your score">
          <ScorePicker
            score={entry.score}
            format={settings.scoreFormat}
            onChange={(value) => setScore(anilistId, value)}
          />
        </Section>

        <Section title="Notes">
          <Input
            ref={notesRef}
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Only you see these."
            accessibilityLabel="Notes"
            style={{
              minHeight: 96,
              paddingHorizontal: 16,
              paddingVertical: 14,
              borderRadius: radii.lg,
              backgroundColor: colors.surfaceContainerLow,
              textAlignVertical: 'top',
            }}
          />
        </Section>

        <Section title="Rewatches">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
            <IconButton
              icon="minus"
              accessibilityLabel="Fewer rewatches"
              disabled={entry.rewatches <= 0}
              onPress={() => update(anilistId, { rewatches: Math.max(0, entry.rewatches - 1) })}
            />
            <Text variant="displayMd">{entry.rewatches}</Text>
            <IconButton
              icon="plus"
              accessibilityLabel="More rewatches"
              onPress={() => update(anilistId, { rewatches: entry.rewatches + 1 })}
            />
            <View style={{ flex: 1 }} />
            {entry.status === 'COMPLETED' ? (
              <Button
                label="Rewatch it"
                variant="secondary"
                onPress={() => {
                  setStatus(anilistId, 'REWATCHING');
                  toast.show('Rewatching from the start', 'success');
                }}
              />
            ) : null}
          </View>
        </Section>

        {/* The four things people reach for stay open; the rest folds behind one
            row, named for what is inside so it is still findable. */}
        <View style={{ paddingTop: 28 }}>
          <Collapsible title="Lists, dates and alerts" defaultOpen={entry.customListIds.length > 0}>
            {/* Shown even with no lists yet, so custom lists can be found from
                the one screen where you would want to file something into one. */}
            <Section
              title="Custom lists"
              hint={lists.length === 0 ? 'A rewatch pile, a seasonal shortlist, whatever you need.' : undefined}
            >
              <ChipGroup>
                {lists.map((list) => (
                  <Chip
                    key={list.id}
                    label={list.name}
                    selected={entry.customListIds.includes(list.id)}
                    onPress={() => toggleListMembership(anilistId, list.id)}
                  />
                ))}
                <Chip
                  label={lists.length === 0 ? 'Create a list' : 'Manage lists'}
                  onPress={() => router.push('/lists')}
                />
              </ChipGroup>
            </Section>

            <Section title="Dates">
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <DateField
                  label="Started"
                  value={entry.startedAt}
                  onChange={(startedAt) => update(anilistId, { startedAt })}
                />
                <DateField
                  label="Finished"
                  value={entry.completedAt}
                  onChange={(completedAt) => update(anilistId, { completedAt })}
                />
              </View>
              <MetaRow label="Last updated" value={formatDate(entry.updatedAt)} />
            </Section>

            <Section title="Alerts and privacy">
              <ToggleRow
                label="Tell me when an episode airs"
                hint={
                  entry.notify === null
                    ? `Following your default, which is ${settings.notifyOnAiringDefault ? 'on' : 'off'}.`
                    : undefined
                }
                value={entry.notify ?? settings.notifyOnAiringDefault}
                onChange={(value) => update(anilistId, { notify: value })}
              />
              <ToggleRow
                label="Keep this entry private"
                value={entry.private}
                onChange={(value) => update(anilistId, { private: value })}
              />
            </Section>
          </Collapsible>
        </View>
      </ScrollView>
    </Screen>
  );
}

/** Saves when you leave the field. Emptying it clears the date. */
function DateField({ label, value, onChange }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [text, setText] = useState(toIsoDay(value));
  useEffect(() => setText(toIsoDay(value)), [value]);

  const save = () => {
    if (text.trim() === toIsoDay(value)) return;
    if (text.trim() === '') {
      onChange(null);
      return;
    }
    const parsed = parseIsoDay(text);
    if (parsed === null) {
      setText(toIsoDay(value));
      toast.error('Use a past date like 2024-05-31');
      return;
    }
    onChange(parsed);
  };

  // Leaving the screen with the cursor still in the field sends no blur.
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);

  return (
    <Field
      label={label}
      value={text}
      onChangeText={setText}
      onBlur={save}
      placeholder="YYYY-MM-DD"
      keyboardType="numbers-and-punctuation"
      maxLength={10}
      style={{ flex: 1 }}
    />
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
