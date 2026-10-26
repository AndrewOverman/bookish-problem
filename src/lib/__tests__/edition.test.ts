import { edition } from '../../testing/fixtures';
import { groupEditions, parseEditionParam, publishedYear, toEdition } from '../edition';

describe('toEdition', () => {
  it('keeps a well-formed edition as it is', () => {
    expect(toEdition(edition())).toEqual(edition());
  });

  it.each([null, undefined, 'a string', 42, [], {}, { title: '   ' }, { title: 7 }])('rejects %p', (value) => {
    expect(toEdition(value)).toBeNull();
  });

  it('drops fields that are not part of an edition', () => {
    const result = toEdition({ ...edition(), id: 'someone-elses-book', created_at: '1999-01-01', is_admin: true });
    expect(result).not.toHaveProperty('id');
    expect(result).not.toHaveProperty('created_at');
    expect(result).not.toHaveProperty('is_admin');
    expect(Object.keys(result!).sort()).toEqual(Object.keys(edition()).sort());
  });

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://example.com/cover.jpg', 'not a url', 42])(
    'refuses cover image %p',
    (cover_url) => {
      expect(toEdition(edition({ cover_url: cover_url as string }))?.cover_url).toBeNull();
    },
  );

  it('keeps Open Library cover images', () => {
    const cover_url = 'https://covers.openlibrary.org/b/id/12345-L.jpg';
    expect(toEdition(edition({ cover_url }))?.cover_url).toBe(cover_url);
  });

  it.each([
    'https://tracker.example.com/pixel.gif',
    'https://covers.openlibrary.org.evil.example/a.jpg',
    'https://user@covers.openlibrary.org/b/id/1-L.jpg',
    'https://books.google.com/books/content?id=abc&printsec=frontcover',
  ])('refuses covers from anywhere else, such as %p', (cover_url) => {
    expect(toEdition(edition({ cover_url }))?.cover_url).toBeNull();
  });

  it('normalises ISBNs and drops malformed ones', () => {
    expect(toEdition(edition({ isbn13: '978-0-14-143951-8' }))?.isbn13).toBe('9780141439518');
    expect(toEdition(edition({ isbn13: '0306406152' }))?.isbn13).toBe('9780306406157');
    expect(toEdition(edition({ isbn13: 'DROP TABLE books' }))?.isbn13).toBeNull();
    expect(toEdition(edition({ isbn10: '12345' }))?.isbn10).toBeNull();
    expect(toEdition(edition({ isbn10: '080442957X' }))?.isbn10).toBe('080442957X');
  });

  it('trims text and caps its length', () => {
    const result = toEdition(edition({ title: `  ${'a'.repeat(2000)}  `, subtitle: '   ' }));
    expect(result?.title).toHaveLength(500);
    expect(result?.subtitle).toBeNull();
  });

  it('keeps only string authors, at most 20', () => {
    const authors = ['Jane Austen', 42, null, '  ', ...Array.from({ length: 30 }, (_, i) => `Author ${i}`)];
    const result = toEdition({ ...edition(), authors });
    expect(result?.authors[0]).toBe('Jane Austen');
    expect(result?.authors).toHaveLength(20);
    expect(result?.authors.every((a) => typeof a === 'string')).toBe(true);
    expect(toEdition({ ...edition(), authors: 'Jane Austen' })?.authors).toEqual([]);
  });

  it.each([0, -5, 1.5, 1e9, '300', NaN])('drops an unrealistic page count %p', (page_count) => {
    expect(toEdition({ ...edition(), page_count })?.page_count).toBeNull();
  });

  it('only accepts Open Library and Google ids that look like ids', () => {
    const result = toEdition(
      edition({ work_key: '../../etc', open_library_key: 'OL1W', google_books_id: 'a b<script>' }),
    );
    expect(result).toMatchObject({ work_key: null, open_library_key: null, google_books_id: null });
    expect(toEdition(edition({ google_books_id: 'zyTCAlFPjgYC' }))?.google_books_id).toBe('zyTCAlFPjgYC');
  });
});

describe('parseEditionParam', () => {
  it('reads an edition passed between screens', () => {
    expect(parseEditionParam(JSON.stringify(edition()))).toEqual(edition());
  });

  it.each([undefined, '', '{not json', 'null', '"just a string"', '[1,2,3]', '{"title":""}'])(
    'returns null for %p instead of throwing',
    (raw) => {
      expect(parseEditionParam(raw)).toBeNull();
    },
  );

  it('sanitises what a crafted link supplies', () => {
    const crafted = JSON.stringify({ title: 'Totally real book', cover_url: 'javascript:alert(document.cookie)', id: 'x' });
    expect(parseEditionParam(crafted)).toMatchObject({ title: 'Totally real book', cover_url: null });
    expect(parseEditionParam(crafted)).not.toHaveProperty('id');
  });
});

describe('publishedYear', () => {
  it.each([
    ['1965', 1965],
    ['June 1990', 1990],
    ['2005-03-01', 2005],
    ['Mar 3, 2001', 2001],
    ['n.d.', null],
    [null, null],
  ])('reads %p as %p', (published_date, year) => {
    expect(publishedYear(edition({ published_date }))).toBe(year);
  });
});

describe('groupEditions', () => {
  it('sorts standard editions oldest first, with unknown dates last', () => {
    const undated = edition({ title: 'Undated', published_date: null });
    const newer = edition({ title: 'Newer', published_date: '2005-03-01' });
    const oldest = edition({ title: 'Oldest', published_date: '1965' });
    const middle = edition({ title: 'Middle', published_date: 'June 1990' });
    expect(groupEditions([undated, newer, oldest, middle]).standard).toEqual([oldest, middle, newer, undated]);
  });

  it('puts named editions with the special ones, keeping their order', () => {
    const paperback = edition({ title: 'Paperback', published_date: '1965' });
    const deluxe = edition({ title: 'Deluxe', edition_name: 'Deluxe Edition', published_date: '2020' });
    const hardcover = edition({ title: 'Hardcover', published_date: '1966' });
    const signed = edition({ title: 'Signed', edition_name: 'Signed Limited Edition', published_date: '1999' });
    expect(groupEditions([deluxe, paperback, signed, hardcover])).toEqual({
      standard: [paperback, hardcover],
      special: [deluxe, signed],
    });
  });

  it('returns empty groups for no editions', () => {
    expect(groupEditions([])).toEqual({ standard: [], special: [] });
  });
});
