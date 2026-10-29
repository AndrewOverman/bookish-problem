import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { addDays, isoDate, type ClubBook } from '../../lib/clubs';
import { friendlyError } from '../../lib/errors';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { colors, typeScale } from '../theme';
import { BookPicker, Cover } from './BookPicker';
import { DateChoice, type DatePreset } from './DateChoice';

const READING_PRESETS: DatePreset[] = [
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
  { label: '2 months', days: 60 },
];
const DEFAULT_DAYS = 30;

type Props = {
  visible: boolean;
  /** Starts with this book already chosen, e.g. a poll's winner. */
  initialBook?: ClubBook | null;
  onClose: () => void;
  onSave: (book: ClubBook, starts: string, ends: string) => Promise<void>;
};

/** The owner picks the club's book and how long everyone has to read it, starting today. */
export function ClubBookSheet({ visible, ...rest }: Props) {
  // Remounted each time it opens, so it starts fresh.
  return visible ? <ClubBookForm {...rest} /> : null;
}

function ClubBookForm({ initialBook = null, onClose, onSave }: Omit<Props, 'visible'>) {
  const today = new Date();
  const [book, setBook] = useState<ClubBook | null>(initialBook);
  const [ends, setEnds] = useState<Date | null>(addDays(today, DEFAULT_DAYS));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!book || !ends) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(book, isoDate(today), isoDate(ends));
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible
      title="Choose the book"
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Save" onPress={save} disabled={!book || !ends} loading={saving} />
        </View>
      }
    >
      {book ? (
        <View style={styles.chosen}>
          <Cover url={book.cover_url} title={book.title} />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={2}>
              {book.title}
            </Text>
            {book.authors.length ? <Text style={styles.authors}>{book.authors.join(', ')}</Text> : null}
          </View>
          <Pressable onPress={() => setBook(null)} accessibilityRole="button" accessibilityLabel="Pick a different book" hitSlop={8}>
            <Text style={styles.change}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <BookPicker onPick={setBook} />
      )}
      <DateChoice
        label="Read until"
        presets={READING_PRESETS}
        from={today}
        value={ends}
        onChange={setEnds}
        min={today}
      />
      <Text style={styles.hint}>Reading starts today, {isoDate(today)}.</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  authors: { fontSize: typeScale.body, color: colors.muted },
  change: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
  hint: { fontSize: typeScale.fine, color: colors.muted },
  footer: { gap: 8 },
  error: { color: colors.danger, fontSize: typeScale.body },
});
