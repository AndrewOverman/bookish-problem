import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { getMyTags, setReadingStatus, updateUserBook } from '../../lib/collection';
import { friendlyError } from '../../lib/errors';
import { parseFinishDate } from '../../lib/stats';
import { isFinished, pickStatus, statusKey, statusLabel, statusOptions, useCustomStatuses } from '../../lib/statuses';
import type { UserBook } from '../../lib/types';
import { colors, serif, ui } from '../theme';
import { CoverFace, FINISHED_GREEN } from './BookFaces';
import { BookSpread } from './BookSpread';
import { SeriesLink } from './SeriesLink';
import { bookLook } from './bookLook';
import { LoanSection } from './LoanSection';
import { TagEditor } from './TagEditor';

/**
 * The finish date, editable so books read before they were added land in the right year on the
 * Statistics screen. Typed as YYYY-MM-DD (or YYYY-MM), saved when the field loses focus.
 */
function FinishedDate({
  value,
  disabled,
  onSave,
}: {
  value: string | null;
  disabled: boolean;
  onSave: (date: string | null) => void;
}) {
  const [text, setText] = useState(value ?? '');
  const [invalid, setInvalid] = useState(false);

  const save = () => {
    const parsed = parseFinishDate(text);
    setInvalid(parsed === undefined);
    if (parsed !== undefined && parsed !== value) onSave(parsed);
  };

  return (
    <View style={styles.finished}>
      <Text style={styles.muted}>Finished</Text>
      <TextInput
        style={[ui.input, styles.dateInput, invalid && { borderColor: colors.danger }]}
        value={text}
        onChangeText={setText}
        onBlur={save}
        onSubmitEditing={save}
        editable={!disabled}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Finished date"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      {invalid ? <Text style={{ color: colors.danger, fontSize: 13 }}>Use a past date like 2024-06-30</Text> : null}
    </View>
  );
}

type Props = {
  item: UserBook;
  /** The collector's name, shown when this is a friend's copy. */
  ownerName: string | null;
  editable: boolean;
  onChanged: () => Promise<void>;
  /**
   * 'page' stacks everything in one column (phones). 'spread' lays it out as an open book:
   * the title page on the left, the collector's own notes on the right (wide screens).
   */
  layout?: 'page' | 'spread';
};

/** What a screen reader says about a rating. */
export const ratingLabel = (rating: number | null | undefined) => (rating ? `Rated ${rating} of 5` : 'Not rated');

/** What one collector has recorded about their copy of a book. */
export function CopyDetails({ item, ownerName, editable, onChanged, layout = 'page' }: Props) {
  const book = item.books;
  const { statuses: customStatuses } = useCustomStatuses(editable ? item.user_id : null);
  const [notes, setNotes] = useState(item.notes ?? '');
  // Notes save when the box loses focus, but closing the book on a phone can skip that (the keyboard
  // stays up while the close button is tapped), so anything unsaved is saved on the way out too.
  const unsaved = useRef({ id: item.id, typed: notes, saved: item.notes ?? '' });
  useEffect(() => {
    unsaved.current = { id: item.id, typed: notes, saved: item.notes ?? '' };
  }, [item.id, item.notes, notes]);
  useEffect(
    () => () => {
      const { id, typed, saved } = unsaved.current;
      if (editable && typed !== saved) updateUserBook(id, { notes: typed.trim() || null }).catch(() => {});
    },
    [editable],
  );
  const tags = item.tags ?? [];
  const [libraryTags, setLibraryTags] = useState<string[][]>([]);
  const userId = editable ? item.user_id : null;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    // Suggestions are a nicety: without them the editor still works.
    getMyTags(userId)
      .then((lists) => live && setLibraryTags(lists))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const saveNotes = () => {
    if (notes === (item.notes ?? '')) return;
    act(() => updateUserBook(item.id, { notes: notes.trim() || null }));
  };

  const facts = [
    ['Edition', book.edition_name],
    ['Format', book.format],
    ['Publisher', book.publisher],
    ['Published', book.published_date],
    ['Pages', book.page_count?.toString()],
    ['ISBN-13', book.isbn13],
  ].filter(([, v]) => v);

  const factsCard = facts.length > 0 && (
    <View style={ui.card}>
      {facts.map(([label, value]) => (
        <Text key={label} style={ui.body}>
          <Text style={styles.muted}>{label}: </Text>
          {value}
        </Text>
      ))}
    </View>
  );

  const yourCopy = (
    <>
      {item.shelf === 'library' && (
        <View style={styles.section}>
          <Text style={styles.label}>Reading status</Text>
          {editable && !isFinished(item) ? (
            // One obvious tap to finish a book; it also saves today as the finish date.
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => act(() => setReadingStatus(item, 'read'))}
              style={({ pressed }) => [styles.finishButton, (pressed || busy) && { opacity: 0.6 }]}
            >
              <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
              <Text style={styles.finishText}>Mark as finished</Text>
            </Pressable>
          ) : null}
          {editable ? (
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Reading status">
              {statusOptions(customStatuses).map((s) => (
                <Pressable
                  key={s.key}
                  disabled={busy}
                  onPress={() => act(() => pickStatus(item, s))}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: statusKey(item) === s.key, disabled: busy }}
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
        {editable ? (
          <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={ratingLabel(item.rating)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
                accessibilityState={{ checked: item.rating === n, disabled: busy }}
                accessibilityHint={item.rating === n ? 'Tap again to clear the rating' : undefined}
                // Tapping the current rating again clears it.
                onPress={() => act(() => updateUserBook(item.id, { rating: item.rating === n ? null : n }))}
                style={styles.star}
              >
                <Ionicons
                  name={item.rating && n <= item.rating ? 'star' : 'star-outline'}
                  size={28}
                  color={colors.primary}
                />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.readOnlyStars} accessible accessibilityLabel={ratingLabel(item.rating)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons key={n} name={item.rating && n <= item.rating ? 'star' : 'star-outline'} size={24} color={colors.primary} />
            ))}
          </View>
        )}
      </View>

      <TagEditor
        tags={tags}
        editable={editable}
        libraryTags={libraryTags}
        onSave={async (next) => {
          await updateUserBook(item.id, { tags: next });
          await onChanged();
        }}
      />

      {(item.started_at || item.finished_at || (editable && item.reading_status === 'read')) && (
        <View style={styles.dates}>
          {item.started_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Started </Text>
              {item.started_at}
            </Text>
          ) : null}
          {editable && item.reading_status === 'read' ? (
            <FinishedDate
              // Remount when the saved date changes, so the field shows what was stored.
              key={item.finished_at ?? ''}
              value={item.finished_at}
              disabled={busy}
              onSave={(finished_at) => act(() => updateUserBook(item.id, { finished_at }))}
            />
          ) : item.finished_at ? (
            <Text style={ui.body}>
              <Text style={styles.muted}>Finished </Text>
              {item.finished_at}
            </Text>
          ) : null}
        </View>
      )}

      <LoanSection item={item} editable={editable} onChanged={onChanged} />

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
    </>
  );

  const footer = (
    <>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      {editable && book.isbn13 ? (
        <Pressable onPress={() => router.push({ pathname: '/book/[isbn]', params: { isbn: book.isbn13! } })}>
          <Text style={styles.link}>Edition page and shelf options</Text>
        </Pressable>
      ) : null}
    </>
  );

  if (layout === 'spread') {
    return (
      <BookSpread
        cloth={bookLook(book).cloth}
        left={
          <>
            <View style={styles.titlePage}>
              <CoverFace book={book} width={160} height={240} finished={isFinished(item)} onLoan={item.on_loan} style={styles.bigCover} />
              {ownerName ? <Text style={styles.owner}>{ownerName}’s copy</Text> : null}
              <Text style={styles.spreadTitle} accessibilityRole="header">
                {book.title}
              </Text>
              {book.subtitle ? <Text style={[ui.subtitle, styles.centered]}>{book.subtitle}</Text> : null}
              <Text style={[styles.byline, styles.centered]}>{book.authors.join(', ')}</Text>
              <SeriesLink book={book} centered />
            </View>
            {factsCard}
          </>
        }
        right={
          <>
            {yourCopy}
            {footer}
          </>
        }
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <CoverFace book={book} width={96} height={144} finished={isFinished(item)} onLoan={item.on_loan} />
        <View style={{ flex: 1, gap: 4 }}>
          {ownerName ? <Text style={styles.owner}>{ownerName}’s copy</Text> : null}
          <Text style={ui.title}>{book.title}</Text>
          {book.subtitle ? <Text style={ui.subtitle}>{book.subtitle}</Text> : null}
          <Text style={ui.body}>{book.authors.join(', ')}</Text>
          <SeriesLink book={book} />
        </View>
      </View>

      {yourCopy}
      {factsCard}
      {footer}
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
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
  finishButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: FINISHED_GREEN,
  },
  finishText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  // Each star's padding makes a 44-point target; it also spaces them out.
  stars: { flexDirection: 'row', marginLeft: -8 },
  star: { padding: 8 },
  readOnlyStars: { flexDirection: 'row', gap: 4 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 20 },
  finished: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  dateInput: { width: 140, paddingVertical: 6 },
  muted: { color: colors.muted },
  notes: { minHeight: 96, textAlignVertical: 'top' },
  link: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  titlePage: { alignItems: 'center', gap: 8, paddingBottom: 8 },
  bigCover: { marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  spreadTitle: { fontFamily: serif, fontSize: 28, fontWeight: '600', color: colors.text, textAlign: 'center' },
  byline: { fontFamily: serif, fontSize: 17, fontStyle: 'italic', color: colors.text },
  centered: { textAlign: 'center' },
});
