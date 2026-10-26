import { book, edition, userBook } from '../../testing/fixtures';
import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  addToShelf,
  createCustomStatus,
  deleteCustomStatus,
  getCustomStatuses,
  getReadBooks,
  getShelf,
  getUserBook,
  getUserBookByIsbn,
  removeUserBook,
  setCustomStatus,
  setReadingStatus,
  updateUserBook,
} from '../collection';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));

beforeEach(() => mock.reset());

describe('addToShelf', () => {
  it("reuses the user's own edition of the ISBN", async () => {
    mock.respond('books', { data: book({ id: 'existing' }) });
    await addToShelf('user-alice', edition(), 'library');

    const books = mock.queries('books');
    expect(books).toHaveLength(1);
    expect(books[0].calls).toEqual(
      expect.arrayContaining([
        ['eq', 'isbn13', '9780141439518'],
        ['eq', 'added_by', 'user-alice'],
      ]),
    );
    const [copy] = mock.queries('user_books');
    expect(mock.arg(copy, 'upsert')).toEqual({ user_id: 'user-alice', book_id: 'existing', shelf: 'library' });
    expect(mock.arg(copy, 'upsert', 1)).toEqual({ onConflict: 'user_id,book_id' });
  });

  it('reuses an edition already on their shelves, such as one saved before editions had owners', async () => {
    mock.respond('books', { data: null });
    mock.respond('user_books', { data: userBook({ books: book({ id: 'older' }) }) });
    await addToShelf('user-alice', edition(), 'wishlist');

    expect(mock.queries('books')).toHaveLength(1);
    const [lookup, copy] = mock.queries('user_books');
    expect(lookup.calls).toEqual(expect.arrayContaining([['eq', 'user_id', 'user-alice']]));
    expect(mock.arg(copy, 'upsert')).toMatchObject({ book_id: 'older', shelf: 'wishlist' });
  });

  it("adds the user's own edition the first time they shelve it, never reusing anyone else's", async () => {
    mock.respond('books', { data: null });
    mock.respond('user_books', { data: null });
    mock.respond('books', { data: book({ id: 'new-book' }) });
    await addToShelf('user-alice', edition(), 'wishlist');

    const [, insert] = mock.queries('books');
    expect(mock.arg(insert, 'insert')).toEqual(edition());
    expect(mock.arg(mock.queries('user_books')[1], 'upsert')).toMatchObject({ book_id: 'new-book', shelf: 'wishlist' });
  });

  it('inserts editions without an ISBN directly', async () => {
    mock.respond('books', { data: book({ id: 'no-isbn', isbn13: null }) });
    await addToShelf('user-alice', edition({ isbn13: null }), 'library');
    const books = mock.queries('books');
    expect(books).toHaveLength(1);
    expect(mock.arg(books[0], 'insert')).toMatchObject({ isbn13: null });
  });

  it('only sends known, well-formed fields to the catalogue', async () => {
    mock.respond('books', { data: null });
    mock.respond('books', { data: book() });
    const tampered = { ...edition(), id: 'hijack', added_by: 'someone-else', cover_url: 'javascript:alert(1)', extra: 'x' };
    await addToShelf('user-alice', tampered, 'library');

    const inserted = mock.arg(mock.queries('books')[1], 'insert') as Record<string, unknown>;
    expect(inserted).not.toHaveProperty('id');
    expect(inserted).not.toHaveProperty('added_by');
    expect(inserted).not.toHaveProperty('extra');
    expect(inserted.cover_url).toBeNull();
  });

  it('refuses an edition with no title and writes nothing', async () => {
    await expect(addToShelf('user-alice', edition({ title: '' }), 'library')).rejects.toThrow('missing its title');
    expect(mock.queries()).toHaveLength(0);
  });

  it('surfaces catalogue errors', async () => {
    mock.respond('books', { data: null });
    mock.respond('books', { error: new Error('violates check constraint') });
    await expect(addToShelf('user-alice', edition(), 'library')).rejects.toThrow('violates check constraint');
    expect(mock.queries('user_books').filter((q) => mock.arg(q, 'upsert'))).toHaveLength(0);
  });

  it('surfaces shelf errors', async () => {
    mock.respond('books', { data: book() });
    mock.respond('user_books', { error: new Error('row-level security') });
    await expect(addToShelf('user-alice', edition(), 'library')).rejects.toThrow('row-level security');
  });
});

describe('reading shelves', () => {
  it('getShelf asks for one user and shelf, newest first', async () => {
    mock.respond('user_books', { data: [userBook()] });
    await expect(getShelf('user-bob', 'wishlist')).resolves.toEqual([userBook()]);
    const [q] = mock.queries('user_books');
    expect(q.calls).toEqual(
      expect.arrayContaining([
        ['select', '*, books(*), custom_status:custom_statuses(id, label)'],
        ['eq', 'user_id', 'user-bob'],
        ['eq', 'shelf', 'wishlist'],
        ['order', 'updated_at', { ascending: false }],
      ]),
    );
  });

  it('getShelf returns an empty list when there is no data', async () => {
    await expect(getShelf('user-bob', 'library')).resolves.toEqual([]);
  });

  it('getShelf throws on errors', async () => {
    mock.respond('user_books', { error: new Error('nope') });
    await expect(getShelf('user-bob', 'library')).rejects.toThrow('nope');
  });

  it('getUserBookByIsbn filters on the joined book', async () => {
    mock.respond('user_books', { data: userBook() });
    await expect(getUserBookByIsbn('user-alice', '9780141439518')).resolves.toEqual(userBook());
    const [q] = mock.queries('user_books');
    expect(q.calls).toEqual(expect.arrayContaining([['select', '*, books!inner(*), custom_status:custom_statuses(id, label)'], ['eq', 'books.isbn13', '9780141439518']]));
  });

  it('getUserBookByIsbn returns null when the user does not own it', async () => {
    await expect(getUserBookByIsbn('user-alice', '9780141439518')).resolves.toBeNull();
  });

  it('getUserBook returns null for a copy the user cannot see', async () => {
    await expect(getUserBook('someone-elses-copy')).resolves.toBeNull();
  });
});

describe('changing a copy', () => {
  it('updateUserBook updates by id', async () => {
    await updateUserBook('copy-1', { notes: 'Loved it' });
    const [q] = mock.queries('user_books');
    expect(q.calls).toEqual([['update', { notes: 'Loved it' }], ['eq', 'id', 'copy-1']]);
  });

  it('removeUserBook deletes by id and throws on error', async () => {
    await removeUserBook('copy-1');
    expect(mock.queries('user_books')[0].calls).toEqual([['delete'], ['eq', 'id', 'copy-1']]);
    mock.respond('user_books', { error: new Error('denied') });
    await expect(removeUserBook('copy-1')).rejects.toThrow('denied');
  });

  describe('setReadingStatus', () => {
    beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-10-12T12:00:00Z')));
    afterEach(() => jest.useRealTimers());

    const sent = () => mock.arg(mock.queries('user_books')[0], 'update');

    it('records the start date the first time a book is being read', async () => {
      await setReadingStatus(userBook(), 'reading');
      expect(sent()).toEqual({ reading_status: 'reading', custom_status_id: null, started_at: '2026-10-12', finished_at: null });
    });

    it('records the finish date when a book is read', async () => {
      await setReadingStatus(userBook({ started_at: '2026-09-01' }), 'read');
      expect(sent()).toEqual({ reading_status: 'read', custom_status_id: null, started_at: '2026-09-01', finished_at: '2026-10-12' });
    });

    it('keeps dates already recorded', async () => {
      await setReadingStatus(userBook({ started_at: '2025-01-01', finished_at: '2025-02-01' }), 'reading');
      expect(sent()).toEqual({ reading_status: 'reading', custom_status_id: null, started_at: '2025-01-01', finished_at: '2025-02-01' });
    });

    it('does not invent dates for other statuses', async () => {
      await setReadingStatus(userBook(), 'did_not_finish');
      expect(sent()).toEqual({ reading_status: 'did_not_finish', custom_status_id: null, started_at: null, finished_at: null });
    });
  });
});

describe('custom statuses', () => {
  it('setCustomStatus puts a copy on the status without touching its built-in one', async () => {
    await setCustomStatus(userBook(), 'status-lent');
    expect(mock.queries('user_books')[0].calls).toEqual([['update', { custom_status_id: 'status-lent' }], ['eq', 'id', 'copy-1']]);
  });

  it('getCustomStatuses asks for one user, oldest first', async () => {
    mock.respond('custom_statuses', { data: [{ id: 's1', user_id: 'user-bob', label: 'Lent out' }] });
    await expect(getCustomStatuses('user-bob')).resolves.toEqual([{ id: 's1', user_id: 'user-bob', label: 'Lent out' }]);
    expect(mock.queries('custom_statuses')[0].calls).toEqual(
      expect.arrayContaining([['eq', 'user_id', 'user-bob'], ['order', 'created_at']]),
    );
  });

  it('createCustomStatus inserts just the label; the database fills in the owner', async () => {
    mock.respond('custom_statuses', { data: { id: 's1', user_id: 'user-alice', label: 'On hold' } });
    await expect(createCustomStatus('On hold')).resolves.toMatchObject({ label: 'On hold' });
    expect(mock.queries('custom_statuses')[0].calls[0]).toEqual(['insert', { label: 'On hold' }]);
  });

  it('deleteCustomStatus deletes by id and throws on error', async () => {
    await deleteCustomStatus('s1');
    expect(mock.queries('custom_statuses')[0].calls).toEqual([['delete'], ['eq', 'id', 's1']]);
    mock.respond('custom_statuses', { error: new Error('denied') });
    await expect(deleteCustomStatus('s1')).rejects.toThrow('denied');
  });
});

describe('getReadBooks', () => {
  it('loads every finished book across shelves, latest finish first', async () => {
    mock.respond('user_books', { data: [userBook({ reading_status: 'read' })] });
    expect(await getReadBooks('user-alice')).toHaveLength(1);
    const [query] = mock.queries('user_books');
    expect(query.calls).toContainEqual(['eq', 'user_id', 'user-alice']);
    expect(query.calls).toContainEqual(['eq', 'reading_status', 'read']);
    expect(query.calls).not.toContainEqual(expect.arrayContaining(['shelf']));
    expect(mock.arg(query, 'order')).toBe('finished_at');
  });

  it('passes errors on', async () => {
    mock.respond('user_books', { error: new Error('offline') });
    await expect(getReadBooks('user-alice')).rejects.toThrow('offline');
  });
});
