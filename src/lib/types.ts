export type Shelf = 'library' | 'wishlist';
export type ReadingStatus = 'want_to_read' | 'reading' | 'read' | 'did_not_finish';

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  want_to_read: 'Want to read',
  reading: 'Reading',
  read: 'Finished',
  did_not_finish: 'Did not finish',
};

/** One edition of a book, as stored in the `books` table. */
export type Edition = {
  isbn13: string | null;
  isbn10: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  published_date: string | null;
  edition_name: string | null;
  format: string | null;
  page_count: number | null;
  cover_url: string | null;
  work_key: string | null;
  open_library_key: string | null;
  google_books_id: string | null;
};

/** A search result: a work, which may have many editions. */
export type Work = {
  key: string; // Open Library work id, e.g. "OL45804W"
  title: string;
  authors: string[];
  firstPublishYear: number | null;
  editionCount: number;
  coverUrl: string | null;
};

export type Book = Edition & { id: string };

export type UserBook = {
  id: string;
  user_id: string;
  book_id: string;
  shelf: Shelf;
  reading_status: ReadingStatus;
  rating: number | null;
  started_at: string | null;
  finished_at: string | null;
  notes: string | null;
  /** The collector's own labels. Missing until migration 0004 has run. */
  tags?: string[];
  /** A status of the collector's own, shown instead of reading_status when set. */
  custom_status_id?: string | null;
  custom_status?: Pick<CustomStatus, 'id' | 'label'> | null;
  /** Lent to someone (who to is private: see lib/loans). Missing until migration 0009 has run. */
  on_loan?: boolean;
  /** When the copy was added and last changed (loaded with every copy). */
  added_at?: string;
  updated_at?: string;
  books: Book;
};

/** A reading status a collector made themselves with the + in the library. */
export type CustomStatus = {
  id: string;
  user_id: string;
  label: string;
};

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
};

/** How libraries are drawn: shelves of book spines (default), shelves of front covers, or a list. */
export type ShelfDisplay = 'spines' | 'covers' | 'list';
