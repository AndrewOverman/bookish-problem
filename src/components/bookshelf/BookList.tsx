import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useRef, type ReactNode, type Ref } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { openShelfBook } from '../../lib/openBook';
import { isFinished, matchesStatus, statusLabel } from '../../lib/statuses';
import { tagTone } from '../../lib/tags';
import type { Book, UserBook } from '../../lib/types';
import { Button } from '../Button';
import type { EmptyAction } from '../EmptyState';
import { StatusFilter } from '../StatusFilter';
import { colors, radius, typeScale, ui } from '../theme';
import { CoverFace } from './BookFaces';
import { ShelfSwitchView, useShelfSwitch } from './ShelfSwitch';

type Props = {
  items: UserBook[];
  loading: boolean;
  onRefresh: () => void;
  emptyText: string;
  showStatusFilter?: boolean;
  /** Whose own statuses the filter shows, and whether they can add and delete them here. */
  statusOwner?: { id: string; editable: boolean };
  fitContent?: boolean;
  /** Drawn above the status chips: the search box and sort button. */
  toolbar?: ReactNode;
  /** A button under the empty message, such as "Scan a book". */
  emptyAction?: EmptyAction | null;
};

export const THUMB_WIDTH = 48;
export const THUMB_HEIGHT = 72;
/** Rows show this many tags; the rest are summed up in a "+N" chip. Screen readers still hear them all. */
export const MAX_LIST_TAGS = 3;

/** A library drawn as a list: cover thumbnail, title, author, rating and tags. Tapping a row opens the book. */
export function BookList({
  items,
  loading,
  onRefresh,
  emptyText,
  emptyAction,
  showStatusFilter,
  statusOwner,
  fitContent,
  toolbar,
}: Props) {
  const switcher = useShelfSwitch();
  const { shown } = switcher;
  const visible = useMemo(() => (shown === 'all' ? items : items.filter((i) => matchesStatus(i, shown))), [items, shown]);

  return (
    <FlatList
      style={[styles.list, fitContent && styles.fit]}
      data={visible}
      keyExtractor={(item) => item.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}
      ListHeaderComponent={
        <>
          {toolbar}
          {showStatusFilter ? (
            <StatusFilter
              value={switcher.filter}
              onChange={switcher.select}
              items={items}
              ownerId={statusOwner?.id}
              editable={statusOwner?.editable}
              onStatusesChanged={onRefresh}
            />
          ) : null}
        </>
      }
      ListEmptyComponent={
        loading ? null : (
          <ShelfSwitchView switcher={switcher}>
            <Text style={[ui.empty, styles.emptyText]}>{emptyText}</Text>
            {emptyAction ? (
              <View style={styles.emptyAction}>
                <Button title={emptyAction.label} onPress={emptyAction.onPress} />
              </View>
            ) : null}
          </ShelfSwitchView>
        )
      }
      renderItem={({ item }) => (
        <ShelfSwitchView switcher={switcher}>
          <ListBook item={item} />
        </ShelfSwitchView>
      )}
    />
  );
}

function ListBook({ item }: { item: UserBook }) {
  const thumb = useRef<View>(null);
  const book = item.books;
  const tags = item.tags ?? [];
  const label = [
    book.title,
    book.authors.join(', '),
    item.shelf === 'library' ? statusLabel(item) : null,
    item.on_loan ? 'On loan' : null,
    item.rating ? `${item.rating} out of 5 stars` : null,
    tags.length ? `Tags: ${tags.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  // The book screen grows out of the thumbnail, the same way it grows out of a cover on the shelf.
  const open = () => {
    const node = thumb.current;
    if (!node) return openShelfBook(item, null, 'covers');
    node.measureInWindow((x, y, w, h) => openShelfBook(item, { x, y, width: w, height: h }, 'covers'));
  };

  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={label}>
      {({ pressed }) => (
        <BookListRow
          book={book}
          rating={item.rating}
          tags={tags}
          finished={isFinished(item)}
          onLoan={item.on_loan}
          pressed={pressed}
          thumbRef={thumb}
        />
      )}
    </Pressable>
  );
}

type RowProps = {
  book: Book;
  rating: number | null;
  tags: string[];
  finished?: boolean;
  onLoan?: boolean;
  pressed?: boolean;
  thumbRef?: Ref<View>;
  style?: StyleProp<ViewStyle>;
};

/** One row of the list view. Also drawn, scaled down, in the Settings preview. */
export function BookListRow({ book, rating, tags, finished, onLoan, pressed, thumbRef, style }: RowProps) {
  const shown = tags.slice(0, MAX_LIST_TAGS);
  const hidden = tags.length - shown.length;
  return (
    <View style={[styles.row, pressed && styles.pressed, style]}>
      <View ref={thumbRef} collapsable={false}>
        <CoverFace book={book} width={THUMB_WIDTH} height={THUMB_HEIGHT} finished={finished} onLoan={onLoan} />
      </View>
      <View style={styles.text}>
        <Text numberOfLines={2} style={styles.title}>
          {book.title}
        </Text>
        {book.authors.length ? (
          <Text numberOfLines={1} style={styles.author}>
            {book.authors.join(', ')}
          </Text>
        ) : null}
        {/* Unrated books show five faint outline stars as a placeholder. */}
        <View style={[styles.stars, !rating && styles.unrated]}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Ionicons key={n} name={rating && n <= rating ? 'star' : 'star-outline'} size={14} color={colors.primary} />
          ))}
        </View>
        {tags.length ? (
          <View style={styles.tags}>
            {shown.map((t) => (
              <Text
                key={t}
                numberOfLines={1}
                style={[styles.tag, { color: tagTone(t).text, backgroundColor: tagTone(t).background }]}
              >
                {t}
              </Text>
            ))}
            {hidden > 0 ? <Text style={[styles.tag, styles.more]}>+{hidden}</Text> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.background },
  fit: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  emptyText: { paddingHorizontal: 24, marginTop: 24 },
  emptyAction: { alignSelf: 'center', minWidth: 200, marginTop: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.tint },
  text: { flex: 1, gap: 4 },
  title: { fontSize: typeScale.item, fontWeight: '700', color: colors.text },
  author: { fontSize: typeScale.body, color: colors.muted },
  stars: { flexDirection: 'row', gap: 2, marginTop: 2 },
  unrated: { opacity: 0.35 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: {
    fontSize: typeScale.fine,
    color: colors.primary,
    backgroundColor: colors.tint,
    borderRadius: radius.small,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  more: { color: colors.muted, backgroundColor: colors.border },
});
