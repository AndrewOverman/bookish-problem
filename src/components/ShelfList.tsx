import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { Text } from 'react-native';

import { matchesStatus, statusLabel } from '../lib/statuses';
import type { UserBook } from '../lib/types';
import { BookGrid } from './BookGrid';
import { BookRow } from './BookRow';
import { useIsWide } from './layout';
import { StatusFilter, type StatusFilterValue } from './StatusFilter';
import { ui } from './theme';

type Props = {
  items: UserBook[];
  loading: boolean;
  onRefresh: () => void;
  emptyText: string;
  /** Replaces the plain empty text, e.g. with an EmptyState. */
  empty?: ReactElement;
  /** Shown above the list, e.g. a PageHeader. */
  header?: ReactElement;
  showStatusFilter?: boolean;
  readOnly?: boolean;
};

export function ShelfList({ items, loading, onRefresh, emptyText, empty, header, showStatusFilter, readOnly }: Props) {
  const [filter, setFilter] = useState<StatusFilterValue>('all');
  const visible = filter === 'all' ? items : items.filter((i) => matchesStatus(i, filter));
  const wide = useIsWide();

  return (
    <BookGrid
      data={visible}
      keyExtractor={(i) => i.id}
      refreshing={loading}
      onRefresh={onRefresh}
      header={
        header || showStatusFilter ? (
          <>
            {header}
            {showStatusFilter ? (
              <StatusFilter
                value={filter}
                onChange={setFilter}
                items={items}
                style={wide && { paddingHorizontal: 0, paddingTop: 0 }}
              />
            ) : null}
          </>
        ) : null
      }
      empty={loading ? null : (empty ?? <Text style={ui.empty}>{emptyText}</Text>)}
      renderItem={(item, card) => (
        <BookRow
          variant={card ? 'card' : 'row'}
          title={item.books.title}
          authors={item.books.authors}
          coverUrl={item.books.cover_url}
          meta={[item.books.edition_name, item.books.format, item.books.publisher].filter(Boolean).join(' · ')}
          badge={item.shelf === 'library' ? statusLabel(item) : null}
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
