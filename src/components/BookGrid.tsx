import { useState, type ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { PAGE_GUTTER, pageStyle, useColumns } from './layout';
import { colors, serif, ui } from './theme';

/**
 * A titled group of items. Groups with no items are left out, header and all.
 * With a `limit`, only that many items show until the "Show more" button under them is pressed.
 */
export type BookSection<T> = { title: string; data: T[]; limit?: number };

type Props<T> = {
  data?: T[];
  /** Splits the list into titled groups; when given, `data` is ignored. */
  sections?: BookSection<T>[];
  keyExtractor: (item: T, index: number) => string;
  /** `card` is true on wide screens, where each item sits in a grid cell instead of a full-width row. */
  renderItem: (item: T, card: boolean) => ReactElement;
  header?: ReactElement | null;
  /** Shown under the items (only when there are some). */
  footer?: ReactElement | null;
  empty?: ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
};

/** Smallest card width before the grid drops a column. */
const MIN_CARD = 340;
/** Half the gap between cards; header content is inset by the same amount so its edges line up with the cards. */
const HALF_GAP = 8;

type Row<T> =
  | { kind: 'header'; title: string }
  | { kind: 'items'; items: T[]; start: number }
  | { kind: 'more'; title: string; hidden: number };

/** Lays sections out as rows, so headers and "Show more" buttons always span every column. */
function sectionRows<T>(sections: BookSection<T>[], columns: number, expanded: Set<string>): Row<T>[] {
  const rows: Row<T>[] = [];
  let start = 0;
  for (const { title, data, limit } of sections) {
    if (data.length === 0) continue;
    const shown = limit === undefined || expanded.has(title) ? data : data.slice(0, limit);
    rows.push({ kind: 'header', title });
    for (let i = 0; i < shown.length; i += columns) {
      rows.push({ kind: 'items', items: shown.slice(i, i + columns), start: start + i });
    }
    if (shown.length < data.length) rows.push({ kind: 'more', title, hidden: data.length - shown.length });
    start += data.length;
  }
  return rows;
}

/** A list of books: full-width rows on phones, a centered grid of cards on wide screens. */
export function BookGrid<T>({ data = [], sections, keyExtractor, renderItem, header, footer, empty, refreshing, onRefresh }: Props<T>) {
  const { wide, columns, onLayout } = useColumns(MIN_CARD);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const refreshControl = onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined;
  const contentContainerStyle = wide ? [pageStyle('wide', true), styles.wideContent, !header && styles.headless] : undefined;
  const listHeader = header && wide ? <View style={styles.inset}>{header}</View> : header;
  const hasItems = sections ? sections.some((s) => s.data.length > 0) : data.length > 0;
  const listFooter = footer && hasItems ? <View style={wide ? styles.inset : undefined}>{footer}</View> : null;

  if (sections) {
    return (
      <FlatList
        style={ui.screen}
        onLayout={onLayout}
        data={sectionRows(sections, columns, expanded)}
        // Enough rows to draw the collapsed sections in one go; the rest render as you scroll.
        initialNumToRender={24}
        keyExtractor={(row) => (row.kind === 'items' ? keyExtractor(row.items[0], row.start) : `${row.kind}:${row.title}`)}
        refreshControl={refreshControl}
        contentContainerStyle={contentContainerStyle}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={empty}
        ListFooterComponent={listFooter}
        renderItem={({ item: row }) =>
          row.kind === 'header' ? (
            <Text style={[styles.sectionTitle, wide && styles.inset]} accessibilityRole="header">
              {row.title}
            </Text>
          ) : row.kind === 'more' ? (
            <View style={[styles.more, wide && styles.inset]}>
              <Button
                title={`Show ${row.hidden} more`}
                variant="secondary"
                onPress={() => setExpanded((prev) => new Set(prev).add(row.title))}
              />
            </View>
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
      ListFooterComponent={listFooter}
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
  more: { paddingHorizontal: 12, paddingVertical: 8, alignItems: 'flex-start' },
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
