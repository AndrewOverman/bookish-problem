import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { READING_STATUS_LABELS, type ReadingStatus, type UserBook } from '../lib/types';
import { BookRow } from './BookRow';
import { colors, ui } from './theme';

type Props = {
  items: UserBook[];
  loading: boolean;
  onRefresh: () => void;
  emptyText: string;
  showStatusFilter?: boolean;
  readOnly?: boolean;
};

const FILTERS: (ReadingStatus | 'all')[] = ['all', 'reading', 'want_to_read', 'read', 'did_not_finish'];

export function ShelfList({ items, loading, onRefresh, emptyText, showStatusFilter, readOnly }: Props) {
  const [filter, setFilter] = useState<ReadingStatus | 'all'>('all');
  const visible = filter === 'all' ? items : items.filter((i) => i.reading_status === filter);

  return (
    <FlatList
      style={ui.screen}
      data={visible}
      keyExtractor={(i) => i.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}
      ListHeaderComponent={
        showStatusFilter ? (
          <View style={styles.filters}>
            {FILTERS.map((f) => (
              <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]}>
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === 'all' ? `All (${items.length})` : READING_STATUS_LABELS[f]}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null
      }
      ListEmptyComponent={loading ? null : <Text style={ui.empty}>{emptyText}</Text>}
      renderItem={({ item }) => (
        <BookRow
          title={item.books.title}
          authors={item.books.authors}
          coverUrl={item.books.cover_url}
          meta={[item.books.edition_name, item.books.format, item.books.publisher].filter(Boolean).join(' · ')}
          badge={item.shelf === 'library' ? READING_STATUS_LABELS[item.reading_status] : null}
          onPress={
            readOnly || !item.books.isbn13
              ? undefined
              : () => router.push({ pathname: '/book/[isbn]', params: { isbn: item.books.isbn13! } })
          }
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextActive: { color: colors.primaryText, fontWeight: '600' },
});
