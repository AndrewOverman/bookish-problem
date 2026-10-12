import type { Book, Edition, UserBook } from '../lib/types';

export function edition(overrides: Partial<Edition> = {}): Edition {
  return {
    isbn13: '9780141439518',
    isbn10: '0141439513',
    title: 'Pride and Prejudice',
    subtitle: null,
    authors: ['Jane Austen'],
    publisher: 'Penguin Classics',
    published_date: '2003',
    edition_name: null,
    format: 'Paperback',
    page_count: 480,
    cover_url: 'https://covers.openlibrary.org/b/id/1-L.jpg',
    work_key: 'OL66554W',
    open_library_key: 'OL7353617M',
    google_books_id: null,
    ...overrides,
  };
}

export function book(overrides: Partial<Book> = {}): Book {
  return { id: 'book-1', ...edition(), ...overrides };
}

export function userBook(overrides: Partial<UserBook> = {}): UserBook {
  return {
    id: 'copy-1',
    user_id: 'user-alice',
    book_id: 'book-1',
    shelf: 'library',
    reading_status: 'want_to_read',
    rating: null,
    started_at: null,
    finished_at: null,
    notes: null,
    tags: [],
    books: book(),
    ...overrides,
  };
}
