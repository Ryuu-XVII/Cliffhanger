import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { useLibraryViewStore } from '@/features/library/hooks/useLibraryView';
import { useLibraryStore } from '@/stores/libraryStore';
import { shareExport } from '@/features/data/importExport';
import { toast } from '@/stores/toastStore';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { Field } from '@/ui/Field';
import { Glyph, type GlyphName } from '@/ui/Icon';
import { ScreenHeader } from '@/ui/Header';
import { Screen } from '@/ui/Screen';
import { EmptyState } from '@/ui/States';
import { Text } from '@/ui/Text';

/**
 * F-18 custom lists. They sit alongside the six standard states rather than
 * replacing them, so an entry is always in exactly one state and any number of
 * custom lists.
 */
export default function ListsScreen() {
  const lists = useLibraryStore((state) => state.lists);
  const entries = useLibraryStore((state) => state.entries);
  const createList = useLibraryStore((state) => state.createList);
  const renameList = useLibraryStore((state) => state.renameList);
  const deleteList = useLibraryStore((state) => state.deleteList);

  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const create = () => {
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    if (lists.some((list) => list.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('You already have a list with that name');
      return;
    }
    createList(trimmed);
    setName('');
    toast.success('List created');
  };

  const confirmDelete = (id: string, listName: string) => {
    Alert.alert(
      `Delete "${listName}"?`,
      'The titles stay in your library. Only the list goes.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteList(id);
            // Library would stay filtered by a list that no longer exists.
            const view = useLibraryViewStore.getState();
            if (view.listId === id) view.setListId(null);
            toast.show('List deleted');
          },
        },
      ],
    );
  };

  const shareList = async (listId: string, listName: string) => {
    const selected = Object.values(entries).filter((entry) => entry.customListIds.includes(listId));
    const payload = JSON.stringify({
      format: 'cliffhanger-shared-list',
      version: 1,
      list: { id: listId, title: listName, createdAt: Date.now() },
      entries: selected.map((entry) => ({
        anilistId: entry.anilistId,
        mediaType: entry.mediaType,
        title: entry.snapshot.title,
        coverImage: entry.snapshot.coverImage,
      })),
    }, null, 2);
    try {
      await shareExport(payload, `cliffhanger-${listId}.json`, 'application/json');
      toast.success('Private list export ready to share');
    } catch {
      toast.error('Could not share that list. Try again.');
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Custom lists" showBack />

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl * 2 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: spacing.gutter }}>
          <Field
            value={name}
            onChangeText={setName}
            onSubmitEditing={create}
            placeholder="Name a new list"
            returnKeyType="done"
            accessibilityLabel="New list name"
            style={{ flex: 1 }}
          />
          <Button label="Add" onPress={create} disabled={name.trim().length === 0} />
        </View>

        {lists.length === 0 ? (
          <EmptyState
            title="No custom lists"
            message="Make one for anything the standard lists can’t say. Comfort rewatches. Films with my brother."
          />
        ) : (
          <View style={{ paddingHorizontal: spacing.gutter, paddingTop: 28, gap: 22 }}>
            {lists.map((list) => {
              const members = Object.values(entries).filter((entry) => entry.customListIds.includes(list.id));
              const save = () => {
                if (draft.trim()) renameList(list.id, draft);
                setEditing(null);
              };
              return (
                <View key={list.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <CoverStack uris={members.slice(0, 3).map((entry) => entry.snapshot.coverImage)} />
                  {editing === list.id ? (
                    <Field
                      value={draft}
                      onChangeText={setDraft}
                      autoFocus
                      onBlur={save}
                      onSubmitEditing={save}
                      accessibilityLabel={`Rename ${list.name}`}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="row" numberOfLines={2}>{list.name}</Text>
                      <Text variant="small" colour="onSurfaceVariant">
                        {`${members.length} ${members.length === 1 ? 'title' : 'titles'}`}
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    <Action icon="share" label={`Share ${list.name}`} onPress={() => void shareList(list.id, list.name)} />
                    <Action
                      icon="edit"
                      label={`Rename ${list.name}`}
                      onPress={() => {
                        setDraft(list.name);
                        setEditing(list.id);
                      }}
                    />
                    <Action icon="trash" label={`Delete ${list.name}`} destructive onPress={() => confirmDelete(list.id, list.name)} />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

/** Three overlapping covers, so a list is recognised by what is in it. */
function CoverStack({ uris }: { uris: Array<string | null> }) {
  const { colors } = useTheme();
  if (uris.length === 0) {
    return <View style={{ width: 72, height: 60, borderRadius: 8, backgroundColor: colors.surfaceContainerLow }} />;
  }
  return (
    <View style={{ width: 72, height: 60 }}>
      {uris.map((uri, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: index * 15 - 2,
            top: -2,
            padding: 2,
            borderRadius: 10,
            backgroundColor: colors.background,
          }}
        >
          <Cover uri={uri} width={42} height={60} radius={8} thumbnail />
        </View>
      ))}
    </View>
  );
}

function Action({ icon, label, onPress, destructive = false }: {
  icon: GlyphName;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 14, bottom: 14, left: 7, right: 7 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Glyph name={icon} size={20} color={destructive ? colors.error : colors.onSurfaceVariant} />
    </Pressable>
  );
}

/* A render error here is contained to this screen: the navigator and every
   other route stay mounted, so backing out still works. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/ui/ErrorBoundary';
