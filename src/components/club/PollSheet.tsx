import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  addDays,
  DEFAULT_POLL_QUESTION,
  endOfDay,
  MAX_POLL_BOOKS,
  MAX_POLL_QUESTION,
  MIN_POLL_BOOKS,
  type ClubBook,
} from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { colors, radius, typeScale, ui } from '../theme';
import { BookPicker, Cover } from './BookPicker';
import { DateChoice, type DatePreset } from './DateChoice';

const CLOSING_PRESETS: DatePreset[] = [
  { label: 'Tomorrow', days: 1 },
  { label: '3 days', days: 3 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
];
const DEFAULT_DAYS = 3;

type Props = {
  visible: boolean;
  onClose: () => void;
  /** `closesAt` is the end of the chosen day. */
  onCreate: (question: string, closesAt: Date, books: ClubBook[]) => Promise<void>;
};

/** The owner starts a poll: a question, 2 to 5 books from search, and the day it closes. */
export function PollSheet({ visible, ...rest }: Props) {
  // Remounted each time it opens, so it starts fresh.
  return visible ? <PollForm {...rest} /> : null;
}

function PollForm({ onClose, onCreate }: Omit<Props, 'visible'>) {
  const today = new Date();
  const [question, setQuestion] = useState('');
  const [books, setBooks] = useState<ClubBook[]>([]);
  const [closes, setCloses] = useState<Date | null>(addDays(today, DEFAULT_DAYS));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = books.length >= MAX_POLL_BOOKS;
  const ready = books.length >= MIN_POLL_BOOKS && closes !== null;

  const add = (book: ClubBook) => setBooks((b) => (b.length >= MAX_POLL_BOOKS ? b : [...b, book]));
  const remove = (index: number) => setBooks((b) => b.filter((_, i) => i !== index));

  const create = async () => {
    if (!ready) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate(question.trim() || DEFAULT_POLL_QUESTION, endOfDay(closes), books);
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible
      title="New poll"
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {books.length < MIN_POLL_BOOKS ? (
            <Text style={styles.hint}>Add at least {MIN_POLL_BOOKS} books to start the poll.</Text>
          ) : null}
          <Button title="Start poll" onPress={create} disabled={!ready} loading={saving} />
        </View>
      }
    >
      <View style={styles.section}>
        <Text style={styles.label}>Question</Text>
        <TextInput
          style={ui.input}
          value={question}
          onChangeText={setQuestion}
          placeholder={DEFAULT_POLL_QUESTION}
          placeholderTextColor={colors.muted}
          maxLength={MAX_POLL_QUESTION}
          accessibilityLabel="Poll question"
        />
      </View>

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Books</Text>
          <Text style={styles.count}>
            {books.length} of {MAX_POLL_BOOKS}
          </Text>
        </View>
        {books.map((book, i) => (
          <View key={`${book.work_key ?? book.title}-${i}`} style={styles.option}>
            <Cover url={book.cover_url} title={book.title} />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={2}>
                {book.title}
              </Text>
              {book.authors.length ? (
                <Text style={styles.authors} numberOfLines={1}>
                  {book.authors.join(', ')}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={() => remove(i)} accessibilityRole="button" accessibilityLabel={`Remove ${book.title}`} hitSlop={8}>
              <Ionicons name="close-circle" size={22} color={colors.muted} />
            </Pressable>
          </View>
        ))}
        {full ? (
          <Text style={styles.hint}>That’s the most a poll can have. Remove one to add another.</Text>
        ) : (
          <BookPicker
            onPick={add}
            picked={books.map((b) => b.work_key).filter((k): k is string => !!k)}
            placeholder="Search to add a book"
          />
        )}
      </View>

      <DateChoice label="Poll closes" presets={CLOSING_PRESETS} from={today} value={closes} onChange={setCloses} min={today} />
      <Text style={styles.hint}>Voting stops at the end of that day.</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  label: { fontSize: typeScale.body, fontWeight: '700', color: colors.text },
  count: { fontSize: typeScale.fine, color: colors.muted },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: radius.small,
    backgroundColor: colors.tint,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  authors: { fontSize: typeScale.fine, color: colors.muted },
  hint: { fontSize: typeScale.fine, color: colors.muted },
  footer: { gap: 8 },
  error: { color: colors.danger, fontSize: typeScale.body },
});
