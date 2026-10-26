import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { searchWorks } from '../../lib/bookApi';
import { bookFromWork, type ClubBook } from '../../lib/clubs';
import { displayCoverUrl } from '../../lib/imageUrls';
import type { Work } from '../../lib/types';
import { colors, radius, typeScale, ui } from '../theme';

const DEBOUNCE_MS = 400;
const LIMIT = 8;

type Props = {
  onPick: (book: ClubBook) => void;
  /** Work keys already chosen, shown ticked rather than addable. */
  picked?: string[];
  /** Stops adding more, e.g. once a poll has 5 books. */
  full?: boolean;
  placeholder?: string;
};

/** A search box over Open Library with results to pick a book from, as you type. */
export function BookPicker({ onPick, picked = [], full = false, placeholder = 'Search by title or author' }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Work[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const inflight = useRef<AbortController | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Searches after a pause in typing, so fast typing sends one request.
  const type = (text: string) => {
    setQuery(text);
    const q = text.trim();
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
    if (!q) {
      setResults([]);
      setLoading(false);
      setSearched('');
      return;
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inflight.current = controller;
      setLoading(true);
      setError(null);
      try {
        setResults(await searchWorks(q, { limit: LIMIT, prefix: true, signal: controller.signal }));
        setSearched(q);
      } catch {
        if (!controller.signal.aborted) setError("Couldn't reach Open Library. Check your connection and try again.");
      } finally {
        if (inflight.current === controller) setLoading(false);
      }
    }, DEBOUNCE_MS);
  };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      inflight.current?.abort();
    },
    [],
  );

  return (
    <View style={styles.wrap}>
      <View style={[ui.input, styles.field]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={type}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search for a book"
        />
        {loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && searched && !results.length && !error ? <Text style={ui.subtitle}>No books found for “{searched}”.</Text> : null}
      {results.map((work) => {
        const chosen = picked.includes(work.key);
        const disabled = chosen || full;
        return (
          <Pressable
            key={work.key}
            onPress={() => onPick(bookFromWork(work))}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={chosen ? `${work.title}, added` : `Add ${work.title}`}
            accessibilityState={{ disabled }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed, full && !chosen && styles.off]}
          >
            <Cover url={work.coverUrl} title={work.title} />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={2}>
                {work.title}
              </Text>
              {work.authors.length ? (
                <Text style={styles.authors} numberOfLines={1}>
                  {work.authors.join(', ')}
                </Text>
              ) : null}
            </View>
            <Ionicons
              name={chosen ? 'checkmark-circle' : 'add-circle-outline'}
              size={24}
              color={chosen ? colors.primary : full ? colors.border : colors.primary}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small book cover, or the title's first letter when there's no picture. */
export function Cover({ url, title, size = 'small' }: { url: string | null; title: string; size?: 'small' | 'large' }) {
  const box = size === 'large' ? styles.coverLarge : styles.cover;
  const uri = displayCoverUrl(url);
  return uri ? (
    <Image source={{ uri }} style={box} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[box, styles.placeholder]}>
      <Text style={[styles.placeholderText, size === 'large' && { fontSize: typeScale.page }]}>{title.slice(0, 1)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0 },
  input: { flex: 1, paddingVertical: 10, fontSize: typeScale.input, color: colors.text, outlineWidth: 0 },
  error: { color: colors.danger, fontSize: typeScale.body },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.tint },
  off: { opacity: 0.5 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: typeScale.body, fontWeight: '600', color: colors.text },
  authors: { fontSize: typeScale.fine, color: colors.muted },
  cover: { width: 36, height: 54, borderRadius: 3, backgroundColor: colors.tint },
  coverLarge: { width: 72, height: 108, borderRadius: 4, backgroundColor: colors.tint },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: typeScale.item, fontWeight: '700', color: colors.muted },
});
