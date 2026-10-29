import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AddYourselfLink } from '../../components/AddYourselfLink';
import { BookGrid } from '../../components/BookGrid';
import { BookRow } from '../../components/BookRow';
import { EmptyState } from '../../components/EmptyState';
import { SeriesResults } from '../../components/SeriesResults';
import { Page, PageHeader, useIsWide } from '../../components/layout';
import { colors, typeScale, ui } from '../../components/theme';
import { useAuth } from '../../lib/auth';
import { normalizeIsbn, searchWorks } from '../../lib/bookApi';
import { onSearchFocusRequest } from '../../lib/searchShortcut';
import type { Work } from '../../lib/types';
import { ownedLabel, useOwnedEditions } from '../../lib/useOwnedEditions';

/**
 * Wait for a pause in typing before searching, so fast typing sends one request.
 * There is no minimum length, so short titles like "1989" still get live results.
 */
const LIVE_DEBOUNCE_MS = 400;
const LIVE_LIMIT = 5;
const FULL_LIMIT = 30;

/** Recent results, so backspacing or retyping shows them instantly. */
const cache = new Map<string, Work[]>();
const CACHE_MAX = 50;

/** Search params that show a series instead of search results (set from a book's series link). */
type SeriesParams = { series?: string; seriesKey?: string };
const NO_SERIES: SeriesParams = { series: undefined, seriesKey: undefined };

export default function SearchScreen() {
  const params = useLocalSearchParams<SeriesParams>();
  const navigation = useNavigation();
  const series = params.series && params.seriesKey ? { name: params.series, key: params.seriesKey, position: null } : null;
  const clearSeries = useCallback(() => navigation.setParams(NO_SERIES as never), [navigation]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Work[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const input = useRef<TextInput>(null);
  const liveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wide = useIsWide();
  // Marks works you already have; refreshed whenever Search comes back into view.
  const { owned, reload: reloadOwned } = useOwnedEditions(useAuth().session?.user.id);
  const [focused, setFocused] = useState(false);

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

  // Search as the user types. A full ISBN is left for Enter, which opens that book directly.
  useEffect(() => {
    const q = query.trim();
    if (!q || normalizeIsbn(q)) return;
    const timer = setTimeout(() => search(q, true), LIVE_DEBOUNCE_MS);
    liveTimer.current = timer;
    return () => clearTimeout(timer);
  }, [query]);

  // Cancel any request still running when leaving the screen.
  useEffect(() => () => inflight.current?.abort(), []);

  // Opening a result keeps the search, so going back shows the same results.
  const openingResult = useRef(false);
  function open(...args: Parameters<typeof router.push>) {
    openingResult.current = true;
    router.push(...args);
  }

  // Tabs stay mounted, so start fresh whenever the user leaves Search for another page.
  useFocusEffect(
    useCallback(() => {
      openingResult.current = false;
      reloadOwned();
      // Computers have a keyboard ready, so the cursor goes straight into the box.
      if (wide) input.current?.focus();
      return () => {
        if (openingResult.current) return;
        if (liveTimer.current) clearTimeout(liveTimer.current);
        inflight.current?.abort();
        inflight.current = null;
        setQuery('');
        setResults([]);
        setLoading(false);
        setSearched(false);
        setError(null);
        clearSeries();
      };
    }, [clearSeries, reloadOwned, wide]),
  );

  useEffect(() => onSearchFocusRequest(() => input.current?.focus()), []);

  function submit() {
    // Enter wins over a live search that hasn't fired yet.
    if (liveTimer.current) clearTimeout(liveTimer.current);
    const isbn = normalizeIsbn(query);
    if (isbn) {
      open({ pathname: '/book/[isbn]', params: { isbn } });
      return;
    }
    const q = query.trim();
    if (q) search(q, false);
  }

  return (
    <View style={ui.screen}>
      <Page width="wide">
        <PageHeader
          title="Search"
          subtitle="Find any book by title, author or ISBN, then pick your edition."
          right={
            // Phones reach bulk add from the Scan tab; wide screens have no Scan tab.
            <Link href="/bulk-add" asChild>
              <Pressable accessibilityRole="link" style={styles.bulk}>
                <Ionicons name="barcode-outline" size={18} color={colors.primary} />
                <Text style={styles.bulkText}>Bulk add with a scanner</Text>
              </Pressable>
            </Link>
          }
        />
        <View style={[styles.bar, wide && styles.wideBar]}>
          <View style={[ui.input, styles.field, focused && styles.focused]}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              ref={input}
              style={styles.input}
              placeholder="Title, author or ISBN"
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={(text) => {
                // Typing starts a new search, so the series gives way to it.
                if (series && text) clearSeries();
                setQuery(text);
                // Clearing the box goes back to the start, rather than leaving the last results under an empty field.
                if (!text.trim()) {
                  inflight.current?.abort();
                  inflight.current = null;
                  setResults([]);
                  setLoading(false);
                  setSearched(false);
                  setError(null);
                }
              }}
              onSubmitEditing={submit}
              // The field draws the focus ring, so the input's own outline is turned off.
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              returnKeyType="search"
              autoCorrect={false}
            />
          </View>
          {loading && results.length > 0 ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        </View>
      </Page>
      {series ? (
        <SeriesResults
          series={series}
          onClear={clearSeries}
          onOpen={(go) => {
            openingResult.current = true;
            go();
          }}
        />
      ) : loading && results.length === 0 ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
      ) : (
        <BookGrid
          data={results}
          keyExtractor={(w) => w.key}
          footer={<AddYourselfLink what="book" />}
          empty={
            error ? (
              <EmptyState icon="cloud-offline-outline" title="Search is unavailable" text={error} />
            ) : searched ? (
              <View>
                <EmptyState icon="book-outline" title="No books found" text="Try a different spelling, an author's name or an ISBN." />
                <View style={{ alignItems: 'center' }}>
                  <AddYourselfLink what="book" />
                </View>
              </View>
            ) : (
              <EmptyState icon="search-outline" title="Search millions of books" text="Results come from Open Library." />
            )
          }
          renderItem={(item, card) => (
            <BookRow
              variant={card ? 'card' : 'row'}
              title={item.title}
              authors={item.authors}
              coverUrl={item.coverUrl}
              owned={ownedLabel(owned.works.get(item.key))}
              meta={[item.firstPublishYear, `${item.editionCount} ${item.editionCount === 1 ? 'edition' : 'editions'}`].filter(Boolean).join(' · ')}
              onPress={() =>
                open({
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

const styles = StyleSheet.create({
  bar: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  wideBar: { paddingHorizontal: 0, paddingTop: 0, maxWidth: 680 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0 },
  input: { flex: 1, paddingVertical: 10, fontSize: typeScale.input, color: colors.text, outlineWidth: 0 },
  focused: { borderColor: colors.primary },
  bulk: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  bulkText: { color: colors.primary, fontWeight: '600', fontSize: typeScale.body },
});
