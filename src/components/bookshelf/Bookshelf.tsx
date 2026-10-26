import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { useLibraryTools } from '../../lib/librarySearch';
import { openShelfBook } from '../../lib/openBook';
import { isFinished, matchesStatus, statusLabel } from '../../lib/statuses';
import type { ShelfDisplay, UserBook } from '../../lib/types';
import type { EmptyAction } from '../EmptyState';
import { LibraryTools } from '../LibraryTools';
import { StatusFilter } from '../StatusFilter';
import { colors, radius, typeScale, ui } from '../theme';
import { BookList } from './BookList';
import { CoverFace, SpineFace } from './BookFaces';
import { bookLook, SHELF_COVER_RATIO } from './bookLook';
import { ShelfSwitchView, useShelfSwitch } from './ShelfSwitch';

type Props = {
  items: UserBook[];
  loading: boolean;
  onRefresh: () => void;
  emptyText: string;
  display: ShelfDisplay;
  showStatusFilter?: boolean;
  /** Whose own statuses the filter shows, and whether they can add and delete them here. */
  statusOwner?: { id: string; editable: boolean };
  /** Shrink the bookcase to its shelves instead of filling the screen (wide screens). */
  fitContent?: boolean;
  /** Drawn above the status chips: the search box and sort button. */
  toolbar?: ReactNode;
  /** A button on the empty message when the library has no books at all, such as "Scan a book". */
  emptyAction?: EmptyAction | null;
};

const SIDE = 10;
/** Width of the bookcase's side panels. */
const FRAME = 10;
export const SPINE_GAP = 3;
export const COVER_GAP = 12;
const COVER_MIN_WIDTH = 96;
/** The bookcase always shows at least this many shelves, empty ones included. */
export const MIN_SHELVES = 3;
/** Height of an empty spine shelf: a typical spine, so empty shelves match full ones. */
const EMPTY_SPINE_HEIGHT = 164;
/** Space above the books on each shelf. */
const ROW_TOP = 24;
const PLANK = 12;
const PLANK_EDGE = 6;
const PLANK_GAP = 4;

type Placed = { item: UserBook; width: number; height: number };
export type Shelf = { key: string; books: Placed[]; emptyHeight: number };

/** Packs books into shelves, then adds empty shelves until there are at least MIN_SHELVES. */
export function layoutShelves(items: UserBook[], display: ShelfDisplay, width: number): Shelf[] {
  const inner = width - (SIDE + FRAME) * 2;
  if (inner <= 0) return [];
  let rows: Placed[][];
  let emptyHeight = EMPTY_SPINE_HEIGHT;
  if (display === 'covers') {
    const cols = Math.max(3, Math.floor((inner + COVER_GAP) / (COVER_MIN_WIDTH + COVER_GAP)));
    const w = (inner - COVER_GAP * (cols - 1)) / cols;
    emptyHeight = w * SHELF_COVER_RATIO;
    rows = [];
    items.forEach((item, i) => {
      if (i % cols === 0) rows.push([]);
      rows[rows.length - 1].push({ item, width: w, height: w * SHELF_COVER_RATIO });
    });
  } else {
    rows = packSpines(items, inner);
  }
  while (rows.length < MIN_SHELVES) rows.push([]);
  return rows.map((books, i) => ({ key: books[0]?.item.id ?? `empty-${i}`, books, emptyHeight }));
}

/** How tall a run of empty shelves is drawn, planks included. */
export function emptyShelvesHeight(shelves: Shelf[]): number {
  return shelves.reduce((sum, s) => sum + ROW_TOP + s.emptyHeight + PLANK + PLANK_EDGE + PLANK_GAP, 0);
}

function packSpines(items: UserBook[], inner: number): Placed[][] {
  const rows: Placed[][] = [];
  let used = Infinity;
  for (const item of items) {
    const { thickness, height } = bookLook(item.books);
    if (used + SPINE_GAP + thickness > inner) {
      rows.push([]);
      used = -SPINE_GAP;
    }
    rows[rows.length - 1].push({ item, width: thickness, height });
    used += SPINE_GAP + thickness;
  }
  return rows;
}

/** A library drawn in the collector's chosen style: shelves of spines or covers, or a list. */
export function Bookshelf({ display, items, emptyText, showStatusFilter, ...rest }: Props) {
  // Libraries with status chips can also be searched and sorted.
  const tools = useLibraryTools(items);
  const query = tools.query.trim();
  const props = {
    ...rest,
    showStatusFilter,
    items: showStatusFilter ? tools.items : items,
    emptyText: query && tools.items.length === 0 ? `No books match “${query}”.` : emptyText,
    // Only a truly empty library gets the button, not one filtered down to nothing.
    emptyAction: items.length === 0 ? rest.emptyAction : null,
    toolbar: showStatusFilter ? (
      <LibraryTools
        query={tools.query}
        onQueryChange={tools.setQuery}
        sort={tools.sort}
        onSortChange={tools.setSort}
        // A friend's shelf isn't "your books".
        own={rest.statusOwner?.editable !== false}
      />
    ) : null,
  };
  return display === 'list' ? <BookList {...props} /> : <Bookcase display={display} {...props} />;
}

/** A library drawn as wooden shelves of books, as spines or covers. Tapping a book opens it. */
function Bookcase({
  items,
  loading,
  onRefresh,
  emptyText,
  emptyAction,
  display,
  showStatusFilter,
  statusOwner,
  fitContent,
  toolbar,
}: Props) {
  const [width, setWidth] = useState(0);
  const switcher = useShelfSwitch();
  const { shown } = switcher;
  const visible = useMemo(() => (shown === 'all' ? items : items.filter((i) => matchesStatus(i, shown))), [items, shown]);
  const shelves = useMemo(() => layoutShelves(visible, display, width), [visible, display, width]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const showEmpty = !loading && width > 0 && visible.length === 0;
  const emptyBoxHeight = showEmpty ? emptyShelvesHeight(shelves) : 0;

  return (
    <FlatList
      testID="bookcase"
      style={[styles.wall, fitContent && styles.fit]}
      onLayout={onLayout}
      data={shelves}
      keyExtractor={(shelf) => shelf.key}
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
          <View style={styles.crown} />
        </>
      }
      ListFooterComponent={
        showEmpty ? (
          // Pulled up over the empty shelves so the message floats in the middle of the bookcase.
          <View
            testID="bookcase-empty"
            pointerEvents="box-none"
            style={[styles.emptyOverlay, { height: emptyBoxHeight, marginTop: -emptyBoxHeight }]}
          >
            <ShelfSwitchView switcher={switcher} style={styles.emptyCard} fadeOnly>
              <Text style={[ui.empty, styles.emptyText]}>{emptyText}</Text>
              {emptyAction ? (
                <Pressable
                  onPress={emptyAction.onPress}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.emptyButton, pressed && styles.emptyButtonPressed]}
                >
                  <Text style={styles.emptyButtonText}>{emptyAction.label}</Text>
                </Pressable>
              ) : null}
            </ShelfSwitchView>
          </View>
        ) : null
      }
      contentContainerStyle={styles.content}
      renderItem={({ item: shelf }) => (
        <View>
          <View style={styles.row}>
            <Compartment width={width} />
            {shelf.books.length === 0 ? <View style={{ height: shelf.emptyHeight }} /> : null}
            {/* Only the books move when the status changes; the shelf itself stays put. */}
            <ShelfSwitchView
              switcher={switcher}
              style={[styles.books, { gap: display === 'covers' ? COVER_GAP : SPINE_GAP }]}
            >
              {shelf.books.map((p) => (
                <ShelfBook key={p.item.id} placed={p} display={display} />
              ))}
            </ShelfSwitchView>
          </View>
          <View style={styles.plank} />
          <View style={styles.plankEdge} />
        </View>
      )}
    />
  );
}

/** The back of one shelf: wood grain, shaded under the shelf above. */
function Compartment({ width }: { width: number }) {
  const lines = Math.ceil(width / GRAIN_STEP);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: lines }, (_, i) => (
        <View
          key={i}
          style={[styles.grain, { left: i * GRAIN_STEP + ((i * 7) % 13), opacity: i % 3 === 0 ? 0.5 : 0.25 }]}
        />
      ))}
      <View style={styles.shadowDeep} />
      <View style={styles.shadowSoft} />
    </View>
  );
}

function ShelfBook({ placed: { item, width, height }, display }: { placed: Placed; display: ShelfDisplay }) {
  const ref = useRef<View>(null);
  const book = item.books;
  const label = [
    book.title,
    book.authors.join(', '),
    item.shelf === 'library' ? statusLabel(item) : null,
    item.on_loan ? 'On loan' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const open = () => {
    const node = ref.current;
    if (!node) return openShelfBook(item, null, display);
    node.measureInWindow((x, y, w, h) => openShelfBook(item, { x, y, width: w, height: h }, display));
  };

  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={label}>
      {({ pressed }) => (
        // Pressing pulls the book a little way off the shelf.
        <View ref={ref} collapsable={false} style={pressed && styles.pulled}>
          {display === 'covers' ? (
            <CoverFace book={book} width={width} height={height} finished={isFinished(item)} onLoan={item.on_loan} />
          ) : (
            <SpineFace book={book} width={width} height={height} finished={isFinished(item)} onLoan={item.on_loan} />
          )}
        </View>
      )}
    </Pressable>
  );
}

const WOOD = '#9A6A43';
const BACK_PANEL = '#4E3423';
const FRAME_WOOD = '#7A5235';
const GRAIN_STEP = 34;

const styles = StyleSheet.create({
  wall: {
    flex: 1,
    backgroundColor: BACK_PANEL,
    borderLeftWidth: FRAME,
    borderRightWidth: FRAME,
    borderColor: FRAME_WOOD,
  },
  fit: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  content: { paddingBottom: 24 },
  crown: { height: 14, backgroundColor: FRAME_WOOD, borderBottomWidth: 3, borderBottomColor: '#5E3E27' },
  emptyOverlay: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyCard: {
    maxWidth: 360,
    paddingHorizontal: 22,
    paddingVertical: 16,
    borderRadius: radius.card,
    backgroundColor: 'rgba(30, 19, 12, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(234, 219, 198, 0.25)',
  },
  emptyText: { color: '#F3E6D3', marginTop: 0, lineHeight: 22 },
  emptyButton: {
    alignSelf: 'center',
    marginTop: 14,
    minHeight: 44,
    paddingHorizontal: 20,
    justifyContent: 'center',
    borderRadius: radius.round,
    backgroundColor: colors.brass,
  },
  emptyButtonPressed: { opacity: 0.8 },
  emptyButtonText: { color: colors.ink, fontWeight: '700', fontSize: typeScale.body },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: SIDE,
    paddingTop: ROW_TOP,
    // Books sliding in from the side stay inside the bookcase.
    overflow: 'hidden',
  },
  books: { flexDirection: 'row', alignItems: 'flex-end' },
  grain: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: '#3A2618' },
  shadowDeep: { position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: 'rgba(0,0,0,0.3)' },
  shadowSoft: { position: 'absolute', top: 6, left: 0, right: 0, height: 12, backgroundColor: 'rgba(0,0,0,0.12)' },
  plank: {
    height: PLANK,
    backgroundColor: WOOD,
    // A gilt edge on each shelf, like foil on a spine.
    borderTopWidth: 2,
    borderTopColor: colors.brass,
  },
  plankEdge: { height: PLANK_EDGE, backgroundColor: '#6E4A2D', marginBottom: PLANK_GAP },
  pulled: { transform: [{ translateY: -8 }] },
});
