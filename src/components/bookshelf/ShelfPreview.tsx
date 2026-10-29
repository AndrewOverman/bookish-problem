import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import type { Book, ShelfDisplay } from '../../lib/types';
import { colors } from '../theme';
import { CoverFace, SpineFace } from './BookFaces';
import { BookListRow } from './BookList';
import { COVER_GAP, SPINE_GAP } from './Bookshelf';
import { bookLook, SHELF_COVER_RATIO, type SpineTheme } from './bookLook';

const classic = (title: string, author: string, isbn13: string, page_count: number): Book => ({
  id: isbn13,
  isbn13,
  isbn10: null,
  title,
  subtitle: null,
  authors: [author],
  publisher: null,
  published_date: null,
  edition_name: null,
  format: null,
  page_count,
  cover_url: `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg?default=false`,
  work_key: null,
  open_library_key: null,
  google_books_id: null,
});

// Well-known books, so the preview reads like a real shelf.
const CLASSICS = [
  classic('The Great Gatsby', 'F. Scott Fitzgerald', '9780743273565', 180),
  classic('A Court of Thorns and Roses', 'Sarah J. Maas', '9781635575569', 448),
  classic("Harry Potter and the Sorcerer's Stone", 'J.K. Rowling', '9780590353427', 309),
  classic('Pride and Prejudice', 'Jane Austen', '9780141439518', 480),
  classic('To Kill a Mockingbird', 'Harper Lee', '9780061120084', 336),
  classic('1984', 'George Orwell', '9780451524935', 328),
  classic('The Hobbit', 'J.R.R. Tolkien', '9780547928227', 300),
  classic('Jane Eyre', 'Charlotte Brontë', '9780141441146', 532),
  classic('The Catcher in the Rye', 'J.D. Salinger', '9780316769488', 277),
  classic('Little Women', 'Louisa May Alcott', '9780147514011', 449),
  classic('Fahrenheit 451', 'Ray Bradbury', '9781451673319', 249),
];

/** The preview is the library shelf drawn at this fraction of its real size. */
const SCALE = 0.6;
/** Cover width on a phone-width library shelf (three across). */
const COVER_WIDTH = 104;
const SPINE_ROW = Math.max(...CLASSICS.map((b) => bookLook(b).height));
const COVER_ROW = COVER_WIDTH * SHELF_COVER_RATIO;
const HEADROOM = 16;
/** Both shelf previews use the taller row, so every option card is the same size. */
const SHELF_ROW = Math.max(SPINE_ROW, COVER_ROW) + HEADROOM;
const FRAME_TOP = 4;
const PLANK = 8;
/** Outer height of every preview, list included. */
const PREVIEW_HEIGHT = FRAME_TOP + SHELF_ROW * SCALE + PLANK;

// One example row: a rating and the collector's own tags.
const LIST_EXAMPLE = { book: CLASSICS[0], rating: 5, tags: ['favorite', 'signed'] };

/**
 * One shelf of real books in the given style, drawn with the library's own book faces
 * and sizes, then scaled down so it fits in a settings card.
 */
export function ShelfPreview({ display, theme }: { display: ShelfDisplay; theme?: SpineTheme }) {
  return display === 'list' ? <ListPreview /> : <BookcasePreview display={display} theme={theme} />;
}

function BookcasePreview({ display, theme }: { display: 'spines' | 'covers'; theme?: SpineTheme }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View onLayout={onLayout} style={styles.case} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={[styles.back, { height: SHELF_ROW * SCALE }]}>
        <View style={styles.shade} />
        {width ? (
          <View
            style={[
              styles.row,
              {
                width: width / SCALE,
                height: SHELF_ROW,
                gap: display === 'covers' ? COVER_GAP : SPINE_GAP,
                transform: [{ scale: SCALE }],
              },
            ]}
          >
            {display === 'covers'
              ? CLASSICS.map((b) => <CoverFace key={b.id} book={b} width={COVER_WIDTH} height={COVER_ROW} theme={theme} />)
              : CLASSICS.map((b) => {
                  const { thickness, height } = bookLook(b);
                  return <SpineFace key={b.id} book={b} width={thickness} height={height} theme={theme} />;
                })}
          </View>
        ) : null}
      </View>
      <View style={styles.plank} />
    </View>
  );
}

/** One row of the list view, drawn with the library's own row and scaled like the shelves. */
function ListPreview() {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View
      onLayout={onLayout}
      style={[styles.listCase, { height: PREVIEW_HEIGHT }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {width ? (
        // Scaled from the left edge; the case centers it vertically.
        <View style={[styles.listRow, { width: width / SCALE, transform: [{ scale: SCALE }] }]}>
          <BookListRow
            book={LIST_EXAMPLE.book}
            rating={LIST_EXAMPLE.rating}
            tags={LIST_EXAMPLE.tags}
            style={styles.listRowInner}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  case: { borderRadius: 8, overflow: 'hidden', borderWidth: FRAME_TOP, borderBottomWidth: 0, borderColor: '#7A5235' },
  back: { backgroundColor: '#4E3423', overflow: 'hidden' },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, height: 8, backgroundColor: 'rgba(0,0,0,0.25)' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    transformOrigin: 'top left',
  },
  plank: { height: PLANK, backgroundColor: '#9A6A43', borderTopWidth: 2, borderTopColor: colors.brass },
  listCase: {
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  listRow: { transformOrigin: 'left center' },
  // The frame already draws the edge, so the row's divider isn't needed.
  listRowInner: { borderBottomWidth: 0 },
});
