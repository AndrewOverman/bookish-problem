import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { updateUserBook } from '../../lib/collection';
import { pickStatus, statusKey, statusLabel, statusOptions, useCustomStatuses } from '../../lib/statuses';
import { addTag, MAX_TAG_LENGTH } from '../../lib/tags';
import type { UserBook } from '../../lib/types';
import { colors, ui } from '../theme';
import { CoverFace } from './BookFaces';


type Props = {
  item: UserBook;
  /** The collector's name, shown when this is a friend's copy. */
  ownerName: string | null;
  editable: boolean;
  onChanged: () => Promise<void>;
};

/** What one collector has recorded about their copy of a book. */
export function CopyDetails({ item, ownerName, editable, onChanged }: Props) {
  const book = item.books;
  const { statuses: customStatuses } = useCustomStatuses(editable ? item.user_id : null);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [newTag, setNewTag] = useState('');
  const tags = item.tags ?? [];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const saveNotes = () => {
    if (notes === (item.notes ?? '')) return;
    act(() => updateUserBook(item.id, { notes: notes.trim() || null }));
  };

  const saveTag = () => {
    let next: string[];
    try {
      next = addTag(tags, newTag);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setNewTag('');
    if (next !== tags) act(() => updateUserBook(item.id, { tags: next }));
  };

  const removeTag = (tag: string) => act(() => updateUserBook(item.id, { tags: tags.filter((t) => t !== tag) }));

  const facts = [
    ['Edition', book.edition_name],
    ['Format', book.format],
    ['Publisher', book.publisher],
    ['Published', book.published_date],
    ['Pages', book.page_count?.toString()],
    ['ISBN-13', book.isbn13],
  ].filter(([, v]) => v);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <CoverFace book={book} width={96} height={144} />
        <View style={{ flex: 1, gap: 4 }}>
          {ownerName ? <Text style={styles.owner}>{ownerName}’s copy</Text> : null}
          <Text style={ui.title}>{book.title}</Text>
          {book.subtitle ? <Text style={ui.subtitle}>{book.subtitle}</Text> : null}
          <Text style={ui.body}>{book.authors.join(', ')}</Text>
        </View>
      </View>

      {item.shelf === 'library' && (
        <View style={styles.section}>
          <Text style={styles.label}>Reading status</Text>
          {editable ? (
            <View style={styles.chips}>
              {statusOptions(customStatuses).map((s) => (
                <Pressable
                  key={s.key}
                  disabled={busy}
                  onPress={() => act(() => pickStatus(item, s))}
                  style={[styles.chip, statusKey(item) === s.key && styles.chipActive]}
                >
                  <Text style={[ui.body, statusKey(item) === s.key && styles.chipTextActive]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={ui.body}>{statusLabel(item)}</Text>
          )}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.label}>Rating</Text>
        <View style={styles.stars}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              disabled={!editable || busy}
              accessibilityRole={editable ? 'button' : undefined}
              accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
              // Tapping the current rating again clears it.
              onPress={() => act(() => updateUserBook(item.id, { rating: item.rating === n ? null : n }))}
            >
              <Ionicons
                name={item.rating && n <= item.rating ? 'star' : 'star-outline'}
                size={28}
                color={colors.primary}
              />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Tags</Text>
        {tags.length ? (
          <View style={styles.chips}>
            {tags.map((t) => (
              <View key={t} style={styles.tag}>
                <Text style={styles.tagText}>{t}</Text>
                {editable ? (
                  <Pressable
                    disabled={busy}
                    onPress={() => removeTag(t)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove tag ${t}`}
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={14} color={colors.primary} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        ) : !editable ? (
          <Text style={ui.body}>No tags.</Text>
        ) : null}
        {editable ? (
          <TextInput
            style={ui.input}
            value={newTag}
            onChangeText={setNewTag}
            onSubmitEditing={saveTag}
            submitBehavior="submit"
            returnKeyType="done"
            maxLength={MAX_TAG_LENGTH}
            editable={!busy}
            placeholder="Add a tag, like signed or book club"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Add a tag"
          />
        ) : null}
      </View>

      {(item.started_at || item.finished_at) && (
        <View style={styles.dates}>
          {item.started_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Started </Text>
              {item.started_at}
            </Text>
          ) : null}
          {item.finished_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Finished </Text>
              {item.finished_at}
            </Text>
          ) : null}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.label}>Notes</Text>
        {editable ? (
          <TextInput
            style={[ui.input, styles.notes]}
            multiline
            value={notes}
            onChangeText={setNotes}
            onBlur={saveNotes}
            placeholder="Where you got it, who signed it, what you thought…"
            placeholderTextColor={colors.muted}
          />
        ) : (
          <Text style={ui.body}>{item.notes || 'No notes yet.'}</Text>
        )}
      </View>

      {facts.length > 0 && (
        <View style={ui.card}>
          {facts.map(([label, value]) => (
            <Text key={label} style={ui.body}>
              <Text style={styles.muted}>{label}: </Text>
              {value}
            </Text>
          ))}
        </View>
      )}

      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      {editable && book.isbn13 ? (
        <Pressable onPress={() => router.push({ pathname: '/book/[isbn]', params: { isbn: book.isbn13! } })}>
          <Text style={styles.link}>Edition page and shelf options</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 20 },
  header: { flexDirection: 'row', gap: 16 },
  owner: { color: colors.primary, fontWeight: '700', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6 },
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  stars: { flexDirection: 'row', gap: 6 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.tint,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  dates: { flexDirection: 'row', gap: 20 },
  muted: { color: colors.muted },
  notes: { minHeight: 96, textAlignVertical: 'top' },
  link: { color: colors.primary, fontWeight: '600', fontSize: 15 },
});
