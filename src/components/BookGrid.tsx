import type { ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { PAGE_GUTTER, pageStyle, useColumns } from './layout';
import { ui } from './theme';

type Props<T> = {
  data: T[];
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
export function BookGrid<T>({ data, keyExtractor, renderItem, header, empty, refreshing, onRefresh }: Props<T>) {
  const { wide, columns, onLayout } = useColumns(MIN_CARD);

  return (
    <FlatList
      // FlatList can't change numColumns on the fly, so a new column count remounts the list.
      key={columns}
      style={ui.screen}
      onLayout={onLayout}
      data={data}
      keyExtractor={keyExtractor}
      numColumns={columns}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined}
      contentContainerStyle={wide ? [pageStyle('wide', true), styles.wideContent, !header && styles.headless] : undefined}
      ListHeaderComponent={header && wide ? <View style={styles.inset}>{header}</View> : header}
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
});
