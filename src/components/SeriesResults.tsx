import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../lib/auth';
import { getSeriesWorks } from '../lib/bookApi';
import { getCopiesOfWorks } from '../lib/collection';
import { openShelfBook } from '../lib/openBook';
import { copiesByWork, nextToRead, positionLabel, sortSeries, type SeriesInfo, type SeriesWork } from '../lib/series';
import { READING_STATUS_LABELS, type UserBook } from '../lib/types';
import { BookGrid } from './BookGrid';
import { BookRow } from './BookRow';
import { EmptyState } from './EmptyState';
import { useIsWide } from './layout';
import { colors, serif } from './theme';

/** Series already looked up this session, so going back to one is instant. */
const cache = new Map<string, { works: SeriesWork[]; exact: boolean }>();

type Props = {
  series: SeriesInfo;
  author: string | null;
  /** Leaves the series and goes back to a plain search. */
  onClear: () => void;
  /** Opening a book keeps the series showing for when the user comes back. */
  onOpen: (open: () => void) => void;
};

function badgeFor(copy: UserBook | undefined, upNext: boolean): string | null {
  if (upNext) return copy ? `Up next · ${copy.shelf === 'wishlist' ? 'On your wishlist' : 'On your shelf'}` : 'Up next';
  if (!copy) return null;
  if (copy.shelf === 'wishlist') return 'On your wishlist';
  return copy.reading_status === 'want_to_read' ? 'On your shelf' : READING_STATUS_LABELS[copy.reading_status];
}

/** Every book in a series, in reading order, marked with what the collector already has. */
export function SeriesResults({ series, author, onClear, onOpen }: Props) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const wide = useIsWide();
  const cacheKey = `${series.key ?? ''}|${series.name}|${author ?? ''}`;
  // Results and failures are kept per series, so switching series never shows the last one's books.
  const [, setLoaded] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const found = cache.get(cacheKey) ?? null;
  const error = failed === cacheKey;
  const [copies, setCopies] = useState<UserBook[]>([]);

  useEffect(() => {
    if (cache.has(cacheKey)) return;
    const controller = new AbortController();
    getSeriesWorks(series, author, controller.signal).then(
      (result) => {
        cache.set(cacheKey, { works: sortSeries(result.works), exact: result.exact });
        setLoaded((n) => n + 1);
      },
      () => !controller.signal.aborted && setFailed(cacheKey),
    );
    return () => controller.abort();
    // `series` is captured by cacheKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  const works = found?.works;
  useEffect(() => {
    if (!userId || !works?.length) return;
    let live = true;
    // Ownership is a nicety on top of the list: without it the list still works.
    getCopiesOfWorks(userId, works.map((w) => w.key))
      .then((c) => live && setCopies(c))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId, works]);

  const owned = useMemo(() => copiesByWork(copies), [copies]);
  const upNext = works ? nextToRead(works, owned) : null;
  const shelved = works?.filter((w) => owned.get(w.key)?.shelf === 'library').length ?? 0;
  const read = works?.filter((w) => owned.get(w.key)?.reading_status === 'read').length ?? 0;

  const summary = works
    ? [
        `${works.length} ${works.length === 1 ? 'book' : 'books'}`,
        shelved ? `${shelved} on your shelves` : null,
        read ? `${read} read` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const header = (
    <View style={[styles.header, !wide && styles.phoneHeader]}>
      <View style={styles.headerText}>
        <Text style={styles.eyebrow}>Series</Text>
        <Text style={styles.name} accessibilityRole="header">
          {series.name}
        </Text>
        {summary ? <Text style={styles.summary}>{summary}</Text> : null}
        {found && !found.exact ? (
          <Text style={styles.note}>
            Open Library doesn’t list this series yet, so these are books that mention “{series.name}”.
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel="Clear series"
        hitSlop={8}
        style={({ pressed }) => [styles.clear, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="close" size={16} color={colors.primary} />
        <Text style={styles.clearText}>Clear</Text>
      </Pressable>
    </View>
  );

  return (
    <BookGrid
      data={works ?? []}
      keyExtractor={(w) => w.key}
      header={header}
      empty={
        !found && !error ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : error ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="Series is unavailable"
            text="Couldn't reach Open Library. Check your connection and try again."
          />
        ) : (
          <EmptyState icon="library-outline" title="No books found" text="Open Library has no other books in this series yet." />
        )
      }
      renderItem={(work, card) => {
        const copy = owned.get(work.key);
        return (
          <BookRow
            variant={card ? 'card' : 'row'}
            title={work.title}
            authors={work.authors}
            coverUrl={work.coverUrl}
            meta={[positionLabel(work.position), work.firstPublishYear].filter(Boolean).join(' · ') || null}
            badge={badgeFor(copy, work.key === upNext)}
            onPress={() =>
              onOpen(() =>
                // Your own copy opens straight to its details; anything else goes to its editions to add one.
                copy
                  ? openShelfBook(copy, null, 'covers')
                  : router.push({
                      pathname: '/work/[key]',
                      params: { key: work.key, title: work.title, authors: work.authors.join('|') },
                    }),
              )
            }
          />
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingBottom: 12 },
  phoneHeader: { paddingHorizontal: 12, paddingTop: 4 },
  headerText: { flex: 1, gap: 2 },
  eyebrow: { fontSize: 12, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.8 },
  name: { fontFamily: serif, fontSize: 24, fontWeight: '600', color: colors.text },
  summary: { fontSize: 14, color: colors.muted },
  note: { fontSize: 13, color: colors.muted, fontStyle: 'italic', marginTop: 4 },
  clear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  clearText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  loading: { marginTop: 32 },
});
