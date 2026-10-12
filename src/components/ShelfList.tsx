import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, Text } from 'react-native';

import { READING_STATUS_LABELS, type UserBook } from '../lib/types';
import { BookRow } from './BookRow';
import { StatusFilter, type StatusFilterValue } from './StatusFilter';
import { ui } from './theme';

type Props = {
  items: UserBook[];
  loading: boolean;
  onRefresh: () => void;
  emptyText: string;
  showStatusFilter?: boolean;
  readOnly?: boolean;
};

export function ShelfList({ items, loading, onRefresh, emptyText, showStatusFilter, readOnly }: Props) {
  const [filter, setFilter] = useState<StatusFilterValue>('all');
  const visible = filter === 'all' ? items : items.filter((i) => i.reading_status === filter);

  return (
    <FlatList
      style={ui.screen}
      data={visible}
      keyExtractor={(i) => i.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}
      ListHeaderComponent={
        showStatusFilter ? <StatusFilter value={filter} onChange={setFilter} total={items.length} /> : null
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

