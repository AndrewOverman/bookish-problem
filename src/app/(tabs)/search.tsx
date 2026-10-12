import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';

import { BookRow } from '../../components/BookRow';
import { colors, ui } from '../../components/theme';
import { normalizeIsbn, searchWorks } from '../../lib/bookApi';
import type { Work } from '../../lib/types';

/** Live results start once the query is this long. */
const LIVE_MIN_CHARS = 5;
/** Wait for a pause in typing before searching, so fast typing sends one request. */
const LIVE_DEBOUNCE_MS = 300;
const LIVE_LIMIT = 5;
const FULL_LIMIT = 30;

/** Recent results, so backspacing or retyping shows them instantly. */
const cache = new Map<string, Work[]>();
const CACHE_MAX = 50;

/** Digits, hyphens and spaces (a partial ISBN): not worth a live title search. */
const looksLikeIsbn = (q: string) => /^[\d\s-]+[xX]?$/.test(q);

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Work[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function search(q: string, live: boolean) {
    inflight.current?.abort();
    const cacheKey = `${live ? 'live' : 'full'}|${q.toLowerCase()}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      setResults(cached);
      setError(null);
      setLoading(false);
      setSearched(true);
      return;
    }
    const controller = new AbortController();
    inflight.current = controller;
    setLoading(true);
    setError(null);
    try {
      const works = await searchWorks(q, {
        limit: live ? LIVE_LIMIT : FULL_LIMIT,
        prefix: live,
        signal: controller.signal,
      });
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(cacheKey, works);
      setResults(works);
    } catch {
      if (controller.signal.aborted) return;
      setError("Couldn't reach Open Library. Check your connection and try again.");
    } finally {
      if (inflight.current === controller) {
        inflight.current = null;
        setLoading(false);
        setSearched(true);
      }
    }
  }

  // Search as the user types, once the query is long enough.
  useEffect(() => {
    const q = query.trim();
    if (q.length < LIVE_MIN_CHARS || looksLikeIsbn(q)) return;
    const timer = setTimeout(() => search(q, true), LIVE_DEBOUNCE_MS);
    liveTimer.current = timer;
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Cancel any request still running when leaving the screen.
  useEffect(() => () => inflight.current?.abort(), []);

  function submit() {
    // Enter wins over a live search that hasn't fired yet.
    if (liveTimer.current) clearTimeout(liveTimer.current);
    const isbn = normalizeIsbn(query);
    if (isbn) {
      router.push({ pathname: '/book/[isbn]', params: { isbn } });
      return;
    }
    const q = query.trim();
    if (q) search(q, false);
  }

  return (
    <View style={ui.screen}>
      <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TextInput
          style={[ui.input, { flex: 1 }]}
          placeholder="Title, author or ISBN"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submit}
          returnKeyType="search"
          autoCorrect={false}
        />
        {loading && results.length > 0 ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </View>
      {loading && results.length === 0 ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(w) => w.key}
          ListEmptyComponent={
            <Text style={ui.empty}>{error ?? (searched ? 'No books found.' : 'Search millions of books on Open Library.')}</Text>
          }
          renderItem={({ item }) => (
            <BookRow
              title={item.title}
              authors={item.authors}
              coverUrl={item.coverUrl}
              meta={[item.firstPublishYear, `${item.editionCount} editions`].filter(Boolean).join(' · ')}
              onPress={() =>
                router.push({
                  pathname: '/work/[key]',
                  params: { key: item.key, title: item.title, authors: item.authors.join('|') },
                })
              }
            />
          )}
        />
      )}
    </View>
  );
}
