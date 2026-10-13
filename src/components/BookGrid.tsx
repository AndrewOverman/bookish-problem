import type { ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { PAGE_GUTTER, pageStyle, useColumns } from './layout';
import { colors, serif, ui } from './theme';

/** A titled group of items. Groups with no items are left out, header and all. */
export type BookSection<T> = { title: string; data: T[] };

type Props<T> = {
  data?: T[];
  /** Splits the list into titled groups; when given, `data` is ignored. */
  sections?: BookSection<T>[];
  keyExtractor: (item: T, index: number) => string;
  /** `card` is true on wide screens, where each item sits in a grid cell instead of a full-width row. */
  renderItem: (item: T, card: boolean) => ReactElement;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
};

/** Smallest card width before the grid drops a column. */
const MIN_CARD = 340;
/** Half the gap between cards; header content is inset by the same amount so its edges line up with the cards. */
const HALF_GAP = 8;

/** A list of books: full-width rows on phones, a centered grid of cards on wide screens. */
type Row<T> = { kind: 'header'; title: string } | { kind: 'items'; items: T[]; start: number };

/** Lays sections out as rows, so a header always starts its own row and spans every column. */
function sectionRows<T>(sections: BookSection<T>[], columns: number): Row<T>[] {
  const rows: Row<T>[] = [];
  let start = 0;
  for (const { title, data } of sections) {
    if (data.length === 0) continue;
    rows.push({ kind: 'header', title });
    for (let i = 0; i < data.length; i += columns) {
      rows.push({ kind: 'items', items: data.slice(i, i + columns), start: start + i });
    }
    start += data.length;
  }
  return rows;
}

export function BookGrid<T>({ data = [], sections, keyExtractor, renderItem, header, empty, refreshing, onRefresh }: Props<T>) {
  const { wide, columns, onLayout } = useColumns(MIN_CARD);
  const refreshControl = onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined;
  const contentContainerStyle = wide ? [pageStyle('wide', true), styles.wideContent, !header && styles.headless] : undefined;
  const listHeader = header && wide ? <View style={styles.inset}>{header}</View> : header;

  if (sections) {
    return (
      <FlatList
        style={ui.screen}
        onLayout={onLayout}
        data={sectionRows(sections, columns)}
        keyExtractor={(row) => (row.kind === 'header' ? `header:${row.title}` : keyExtractor(row.items[0], row.start))}
        refreshControl={refreshControl}
        contentContainerStyle={contentContainerStyle}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={empty}
        renderItem={({ item: row }) =>
          row.kind === 'header' ? (
            <Text style={[styles.sectionTitle, wide && styles.inset]} accessibilityRole="header">
              {row.title}
            </Text>
          ) : wide ? (
            <View style={styles.row}>
              {row.items.map((item, i) => (
                <View key={keyExtractor(item, row.start + i)} style={[styles.cell, { width: `${100 / columns}%` }]}>
                  {renderItem(item, true)}
                </View>
              ))}
            </View>
          ) : (
            renderItem(row.items[0], false)
          )
        }
      />
    );
  }

  return (
    <FlatList
      // FlatList can't change numColumns on the fly, so a new column count remounts the list.
      key={columns}
      style={ui.screen}
      onLayout={onLayout}
      data={data}
      keyExtractor={keyExtractor}
      numColumns={columns}
      refreshControl={refreshControl}
      contentContainerStyle={contentContainerStyle}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      renderItem={({ item }) =>
        wide ? <View style={[styles.cell, { width: `${100 / columns}%` }]}>{renderItem(item, true)}</View> : renderItem(item, false)
      }
    />
  );
}

const styles = StyleSheet.create({
  wideContent: { paddingBottom: 48, paddingHorizontal: PAGE_GUTTER - HALF_GAP },
  headless: { paddingTop: 8 },
  inset: { paddingHorizontal: HALF_GAP },
  cell: { padding: HALF_GAP },
  row: { flexDirection: 'row' },
  sectionTitle: {
    fontFamily: serif,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 8,
  },
});
