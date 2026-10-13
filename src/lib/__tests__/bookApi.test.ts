import { getBookSeries, getEditions, getSeriesWorks, lookupIsbn, normalizeIsbn, searchWorks } from '../bookApi';

type Route = [match: string | RegExp, body: unknown, status?: number];

/** Answers fetch calls from a list of URL patterns; anything unmatched is a 404. */
function mockFetch(routes: Route[]) {
  const fetchMock = jest.fn(async (url: string, _init?: RequestInit) => {
    const route = routes.find(([m]) => (typeof m === 'string' ? url.includes(m) : m.test(url)));
    const status = route ? (route[2] ?? 200) : 404;
    return { ok: status < 400, status, json: async () => route?.[1] } as Response;
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const urls = (fetchMock: jest.Mock) => fetchMock.mock.calls.map((c) => c[0] as string);

afterEach(() => jest.restoreAllMocks());

describe('normalizeIsbn', () => {
  it.each([
    ['9780141439518', '9780141439518'],
    ['978-0-14-143951-8', '9780141439518'],
    [' 978 0141439518 ', '9780141439518'],
    ['9798602405508', '9798602405508'],
  ])('keeps a valid ISBN-13: %s', (input, expected) => {
    expect(normalizeIsbn(input)).toBe(expected);
  });

  it.each([
    ['0306406152', '9780306406157'],
    ['0-306-40615-2', '9780306406157'],
    ['080442957X', '9780804429573'],
    ['080442957x', '9780804429573'],
  ])('converts an ISBN-10 to ISBN-13: %s', (input, expected) => {
    expect(normalizeIsbn(input)).toBe(expected);
  });

  it.each(['', 'abc', '12345', '97801414395', '97801414395189', '1234567890123', 'X123456789'])(
    'rejects %p',
    (input) => {
      expect(normalizeIsbn(input)).toBeNull();
    },
  );
});

describe('lookupIsbn', () => {
  const olEdition = {
    key: '/books/OL7353617M',
    title: 'Pride and Prejudice',
    publishers: ['Penguin'],
    publish_date: '2003',
    physical_format: 'Paperback',
    number_of_pages: 480,
    covers: [-1, 12345],
    isbn_13: ['9780141439518'],
    isbn_10: ['0141439513'],
    works: [{ key: '/works/OL66554W' }],
    authors: [{ key: '/authors/OL21594A' }],
  };

  it('returns nothing and makes no request for an invalid ISBN', async () => {
    const fetchMock = mockFetch([]);
    await expect(lookupIsbn('not an isbn')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('looks the book up on Open Library and resolves author names', async () => {
    const fetchMock = mockFetch([
      ['/isbn/9780141439518.json', olEdition],
      ['/authors/OL21594A.json', { name: 'Jane Austen' }],
    ]);
    const result = await lookupIsbn('978-0-14-143951-8');
    expect(result).toEqual({
      isbn13: '9780141439518',
      isbn10: '0141439513',
      title: 'Pride and Prejudice',
      subtitle: null,
      authors: ['Jane Austen'],
      publisher: 'Penguin',
      published_date: '2003',
      edition_name: null,
      format: 'Paperback',
      page_count: 480,
      cover_url: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
      work_key: 'OL66554W',
      open_library_key: 'OL7353617M',
      google_books_id: null,
    });
    expect(urls(fetchMock).some((u) => u.includes('googleapis'))).toBe(false);
  });

  it('only asks for the first three authors', async () => {
    const fetchMock = mockFetch([
      ['/isbn/', { ...olEdition, authors: [1, 2, 3, 4, 5].map((n) => ({ key: `/authors/OL${n}A` })) }],
      [/\/authors\/OL\dA\.json/, { name: 'Someone' }],
    ]);
    const result = await lookupIsbn('9780141439518');
    expect(result?.authors).toHaveLength(3);
    expect(urls(fetchMock).filter((u) => u.includes('/authors/'))).toHaveLength(3);
  });

  it('falls back to an ISBN cover image when the edition has none', async () => {
    mockFetch([['/isbn/', { ...olEdition, covers: undefined, authors: [] }]]);
    const result = await lookupIsbn('9780141439518');
    expect(result?.cover_url).toBe('https://covers.openlibrary.org/b/isbn/9780141439518-L.jpg?default=false');
  });

  it('fills in the ISBN-13 when Open Library only lists an ISBN-10', async () => {
    mockFetch([['/isbn/', { ...olEdition, isbn_13: undefined, isbn_10: ['0306406152'], authors: [] }]]);
    const result = await lookupIsbn('0306406152');
    expect(result?.isbn13).toBe('9780306406157');
  });

  it('falls back to Google Books and upgrades the cover to https', async () => {
    const fetchMock = mockFetch([
      [
        'googleapis.com/books/v1/volumes?q=isbn:9780141439518',
        {
          items: [
            {
              id: 'abc123',
              volumeInfo: {
                title: 'Pride and Prejudice',
                authors: ['Jane Austen'],
                pageCount: 432,
                imageLinks: { thumbnail: 'http://books.google.com/cover.jpg' },
                industryIdentifiers: [
                  { type: 'ISBN_10', identifier: '0141439513' },
                  { type: 'ISBN_13', identifier: '9780141439518' },
                ],
              },
            },
          ],
        },
      ],
    ]);
    const result = await lookupIsbn('9780141439518');
    expect(result).toMatchObject({
      title: 'Pride and Prejudice',
      authors: ['Jane Austen'],
      page_count: 432,
      cover_url: 'https://books.google.com/cover.jpg',
      google_books_id: 'abc123',
      isbn10: '0141439513',
    });
    expect(urls(fetchMock)[0]).toContain('openlibrary.org/isbn/9780141439518.json');
  });

  it('returns null when neither source knows the book', async () => {
    mockFetch([['googleapis', { totalItems: 0 }]]);
    await expect(lookupIsbn('9780141439518')).resolves.toBeNull();
  });

  it('returns null instead of throwing when the network fails', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(lookupIsbn('9780141439518')).resolves.toBeNull();
  });
});

describe('searchWorks', () => {
  it('does not search for blank queries', async () => {
    const fetchMock = mockFetch([]);
    await expect(searchWorks('   ')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps results and fills in missing fields', async () => {
    mockFetch([
      [
        '/search.json',
        {
          docs: [
            { key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, edition_count: 120, cover_i: 99 },
            { key: '/works/OL2W', title: 'Untitled' },
          ],
        },
      ],
    ]);
    await expect(searchWorks('dune')).resolves.toEqual([
      { key: 'OL1W', title: 'Dune', authors: ['Frank Herbert'], firstPublishYear: 1965, editionCount: 120, coverUrl: 'https://covers.openlibrary.org/b/id/99-M.jpg' },
      { key: 'OL2W', title: 'Untitled', authors: [], firstPublishYear: null, editionCount: 0, coverUrl: null },
    ]);
  });

  it('encodes the query so it cannot add its own URL parameters', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [] }]]);
    await searchWorks('war & peace&limit=1000#x');
    const url = new URL(urls(fetchMock)[0]);
    expect(url.searchParams.get('q')).toBe('war & peace&limit=1000#x');
    expect(url.searchParams.get('limit')).toBe('30');
  });

  it('passes the limit and abort signal through', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [] }]]);
    const controller = new AbortController();
    await searchWorks('dune', { limit: 5, signal: controller.signal });
    expect(new URL(urls(fetchMock)[0]).searchParams.get('limit')).toBe('5');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ signal: controller.signal });
  });

  it.each([
    ['harry pot', 'harry (pot OR pot*)'],
    ['dune', '(dune OR dune*)'],
    ['Les Misérables', 'Les (Misérables OR Misérables*)'],
    ['lord of the rings', 'lord of the (rings OR rings*)'],
    ['hunger   games', 'hunger (games OR games*)'],
    ['harry po', 'harry po'],
    ['harry ', '(harry OR harry*)'],
    ['dune!', 'dune!'],
  ])('prefix search turns %p into %p', async (input, expected) => {
    const fetchMock = mockFetch([['/search.json', { docs: [{ key: '/works/OL1W', title: 'x' }] }]]);
    await searchWorks(input, { prefix: true });
    expect(new URL(urls(fetchMock)[0]).searchParams.get('q')).toBe(expected);
  });

  it('retries a prefix search with the exact words when it finds nothing', async () => {
    const fetchMock = mockFetch([]);
    fetchMock.mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => ({ docs: [] }) }) as Response);
    fetchMock.mockImplementationOnce(
      async () =>
        ({ ok: true, status: 200, json: async () => ({ docs: [{ key: '/works/OL27448W', title: 'The Lord of the Rings' }] }) }) as Response,
    );
    const works = await searchWorks('lord of the rings', { prefix: true });
    const queries = urls(fetchMock).map((u) => new URL(u).searchParams.get('q'));
    expect(queries).toEqual(['lord of the (rings OR rings*)', 'lord of the rings']);
    expect(works.map((w) => w.title)).toEqual(['The Lord of the Rings']);
  });

  it('does not retry when the prefix search finds results', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [{ key: '/works/OL1W', title: 'Dune' }] }]]);
    await searchWorks('dune', { prefix: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends a single request for a full search with no results', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [] }]]);
    await searchWorks('lord of the rings');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list when Open Library errors', async () => {
    mockFetch([['/search.json', {}, 500]]);
    await expect(searchWorks('dune')).resolves.toEqual([]);
  });
});

describe('getEditions', () => {
  it('lists the editions of a work in Open Library order', async () => {
    mockFetch([
      [
        '/works/OL1W/editions.json',
        {
          entries: [
            { key: '/books/OL1M', title: 'Dune', isbn_13: ['9780441013593'] },
            { key: '/books/OL2M', title: 'Dune', edition_name: 'Deluxe Edition', isbn_13: ['9780593099322'] },
          ],
        },
      ],
    ]);
    const editions = await getEditions('OL1W', ['Frank Herbert']);
    expect(editions.map((e) => e.edition_name)).toEqual([null, 'Deluxe Edition']);
    expect(editions[0].authors).toEqual(['Frank Herbert']);
  });

  it('keeps the work key inside the editions path', async () => {
    const fetchMock = mockFetch([]);
    await getEditions('../search.json?q=x');
    const url = new URL(urls(fetchMock)[0]);
    expect(url.pathname).toBe('/works/..%2Fsearch.json%3Fq%3Dx/editions.json');
  });

  it('returns an empty list for an unknown work', async () => {
    mockFetch([]);
    await expect(getEditions('OL0W')).resolves.toEqual([]);
  });
});

describe('getBookSeries', () => {
  it('uses the series Open Library links the work to', async () => {
    const fetchMock = mockFetch([
      ['search.json', { docs: [{ key: '/works/OL82563W', title: 'Azkaban', series_key: ['OL1L'], series_name: ['Harry Potter'], series_position: ['3'] }] }],
    ]);
    await expect(getBookSeries({ work_key: 'OL82563W', open_library_key: 'OL1M' })).resolves.toEqual({
      key: 'OL1L',
      name: 'Harry Potter',
      position: '3',
    });
    expect(decodeURIComponent(urls(fetchMock)[0])).toContain('q=key:"/works/OL82563W"');
    expect(urls(fetchMock)).toHaveLength(1);
  });

  it("falls back to the edition's own series line", async () => {
    mockFetch([
      ['search.json', { docs: [{ key: '/works/OL1W', title: 'Guards! Guards!' }] }],
      ['/books/OL9M.json', { series: ['Discworld ; 8'] }],
    ]);
    await expect(getBookSeries({ work_key: 'OL1W', open_library_key: 'OL9M' })).resolves.toEqual({
      key: null,
      name: 'Discworld',
      position: '8',
    });
  });

  it('is null when neither says', async () => {
    mockFetch([['search.json', { docs: [] }], ['/books/OL9M.json', {}]]);
    await expect(getBookSeries({ work_key: 'OL1W', open_library_key: 'OL9M' })).resolves.toBeNull();
  });
});

describe('getSeriesWorks', () => {
  it('lists a linked series by key, with each book’s place in that series', async () => {
    const fetchMock = mockFetch([
      [
        'series_key',
        {
          docs: [
            { key: '/works/OL2W', title: 'Chamber', series_key: ['OL9L', 'OL1L'], series_name: ['Other', 'Harry Potter'], series_position: ['7', '2'] },
          ],
        },
      ],
    ]);
    const result = await getSeriesWorks({ key: 'OL1L', name: 'Harry Potter', position: '3' }, 'J. K. Rowling');
    expect(result).toEqual({ exact: true, works: [expect.objectContaining({ key: 'OL2W', title: 'Chamber', position: '2' })] });
    expect(decodeURIComponent(urls(fetchMock)[0])).toContain('q=series_key:OL1L');
  });

  it('falls back to a search for the name and author when the series isn’t linked', async () => {
    const fetchMock = mockFetch([
      ['q=series_name', { docs: [] }],
      [/search\.json/, { docs: [{ key: '/works/OL5W', title: 'Mort' }] }],
    ]);
    const result = await getSeriesWorks({ key: null, name: 'Discworld', position: '4' }, 'Terry Pratchett');
    expect(result).toEqual({ exact: false, works: [expect.objectContaining({ key: 'OL5W', position: null })] });
    expect(decodeURIComponent(urls(fetchMock)[1])).toContain('q="Discworld" author:"Terry Pratchett"');
  });
});
