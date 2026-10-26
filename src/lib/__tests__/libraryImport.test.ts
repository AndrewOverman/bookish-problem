import { createSupabaseMock } from '../../testing/supabaseMock';
import { libraryCsv } from '../libraryExport';
import { cleanTags, detectSource, importLibrary, isoDate, parseImport } from '../libraryImport';
import type { UserBook } from '../types';

const mock = createSupabaseMock();
jest.mock('../supabase', () => ({
  get supabase() {
    return mock.client;
  },
  isSupabaseConfigured: true,
}));

const GOODREADS = [
  'Book Id,Title,Author,Additional Authors,ISBN,ISBN13,My Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Bookshelves,Exclusive Shelf,My Review,Private Notes,Owned Copies',
  '1,Emma,Jane Austen,,"=""0141439580""","=""9780141439587""",5,Penguin,Paperback,474,2003,1815,2024/03/09,"classics, re-reads, read",read,Loved it,,1',
  '2,Middlemarch,George Eliot,,"=""""","=""""",0,,,,,,,to-read,to-read,,,0',
  '3,,Nobody,,,,0,,,,,,,,read,,,0',
].join('\n');

const STORYGRAPH = [
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?',
  'Piranesi,Susanna Clarke,,9781635575996,hardcover,read,2023/01/01,2023/02/03,"2022/05/01-2022/05/09, 2023/01/02-2023/02/03",2,,,,,,,,4.5,Strange and lovely,,,"fantasy, favourites",Yes',
  'Circe,Madeline Miller,,9780316556347,paperback,to-read,2023/01/01,,,0,,,,,,,,,,,,,No',
].join('\n');

beforeEach(() => mock.reset());

describe('detectSource', () => {
  it('knows each export by its columns', () => {
    expect(detectSource(['Book Id', 'Title', 'Exclusive Shelf'])).toBe('goodreads');
    expect(detectSource(['Title', 'ISBN/UID', 'Read Status'])).toBe('storygraph');
    expect(detectSource(['Title', 'ISBN-13', 'Shelf', 'Status'])).toBe('bookish');
    expect(detectSource(['Name', 'Price'])).toBeNull();
  });
});

describe('helpers', () => {
  it('reads dates in either style and rejects nonsense', () => {
    expect(isoDate('2024/3/9')).toBe('2024-03-09');
    expect(isoDate('2024-03-09')).toBe('2024-03-09');
    expect(isoDate('2024/13/01')).toBeNull();
    expect(isoDate('')).toBeNull();
  });

  it('keeps tags within the app’s rules', () => {
    const many = Array.from({ length: 12 }, (_, i) => `tag ${i}`);
    expect(cleanTags([' Fantasy ', 'fantasy', '', 'x'.repeat(40)])).toEqual(['Fantasy', 'x'.repeat(30)]);
    expect(cleanTags(many)).toHaveLength(10);
  });
});

describe('parseImport', () => {
  it('reads a Goodreads export', () => {
    const { source, rows, skipped } = parseImport(GOODREADS);
    expect(source).toBe('goodreads');
    expect(skipped).toBe(1);
    expect(rows[0]).toMatchObject({
      edition: { title: 'Emma', authors: ['Jane Austen'], isbn13: '9780141439587', page_count: 474, format: 'Paperback' },
      status: 'read',
      rating: 5,
      finished_at: '2024-03-09',
      tags: ['classics', 're reads'],
      notes: 'Loved it',
      toRead: false,
    });
    expect(rows[1]).toMatchObject({ edition: { title: 'Middlemarch', isbn13: null }, status: 'want_to_read', rating: null, toRead: true });
  });

  it('reads a StoryGraph export', () => {
    const { source, rows } = parseImport(STORYGRAPH);
    expect(source).toBe('storygraph');
    expect(rows[0]).toMatchObject({
      edition: { title: 'Piranesi', format: 'Hardcover', isbn13: '9781635575996' },
      status: 'read',
      rating: 5,
      started_at: '2023-01-02',
      finished_at: '2023-02-03',
      tags: ['fantasy', 'favourites'],
      toRead: false,
    });
    expect(rows[1]).toMatchObject({ status: 'want_to_read', toRead: true });
  });

  it('reads back this app’s own export', () => {
    const copy = {
      shelf: 'wishlist',
      reading_status: 'reading',
      rating: 4,
      started_at: '2026-10-01',
      finished_at: null,
      tags: ['cosy', 'book club'],
      notes: 'From Sam',
      added_at: '2026-09-30T10:00:00Z',
      books: {
        title: 'Emma',
        subtitle: null,
        authors: ['Jane Austen'],
        isbn13: '9780141439587',
        isbn10: '0141439580',
        publisher: 'Penguin',
        published_date: '2003',
        format: 'Paperback',
        page_count: 474,
        edition_name: null,
      },
    } as unknown as UserBook;
    const { source, rows } = parseImport(libraryCsv([copy]));
    expect(source).toBe('bookish');
    expect(rows[0]).toMatchObject({
      edition: { title: 'Emma', isbn13: '9780141439587', publisher: 'Penguin' },
      shelf: 'wishlist',
      status: 'reading',
      rating: 4,
      started_at: '2026-10-01',
      tags: ['cosy', 'book club'],
      notes: 'From Sam',
    });
  });

  it('says so when the file is from somewhere else', () => {
    expect(() => parseImport('Name,Price\nx,1')).toThrow('doesn’t look like');
  });
});

describe('importLibrary', () => {
  it('adds new books, leaves ones already there, and puts to-read books on the chosen shelf', async () => {
    const { rows } = parseImport(GOODREADS);
    mock.respond('user_books', { data: [] }); // none of these ISBNs are on their shelves yet
    mock.respond('books', { data: [{ id: 'b-emma', isbn13: '9780141439587' }] }); // they added Emma before
    mock.respond('books', { data: [{ id: 'b-mid' }] }); // Middlemarch has no ISBN, so it's added
    mock.respond('user_books', { data: [{ book_id: 'b-emma' }] }); // and the person already has Emma
    mock.respond('user_books', {});
    const progress = jest.fn();

    const result = await importLibrary('u1', rows, 'wishlist', progress);

    expect(result).toEqual({ added: 1, alreadyHad: 1, failed: 0 });
    const insert = mock.queries('user_books').find((q) => q.calls.some((c) => c[0] === 'insert'));
    expect(mock.arg(insert, 'insert')).toEqual([expect.objectContaining({ user_id: 'u1', book_id: 'b-mid', shelf: 'wishlist', reading_status: 'want_to_read' })]);
    expect(progress).toHaveBeenLastCalledWith(1);
    // Only the person's own editions are looked up, never anybody else's.
    const lookup = mock.queries('books')[0];
    expect(lookup.calls).toEqual(expect.arrayContaining([['eq', 'added_by', 'u1']]));
  });

  it('counts books that could not be saved', async () => {
    const { rows } = parseImport(STORYGRAPH);
    mock.respond('user_books', { data: [] });
    mock.respond('books', { data: [] });
    mock.respond('books', { data: [{ id: 'b1', isbn13: '9781635575996' }, { id: 'b2', isbn13: '9780316556347' }] });
    mock.respond('user_books', { data: [] });
    mock.respond('user_books', { error: { message: 'nope' } });

    expect(await importLibrary('u1', rows, 'library')).toEqual({ added: 0, alreadyHad: 0, failed: 2 });
  });
});
