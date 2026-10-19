import { OpenLibraryBusyError, clearBookApiCache, getBookSeries, getEditions, getSeriesWorks, lookupIsbn, normalizeIsbn, searchWorks } from '../bookApi';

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

afterEach(() => {
  jest.restoreAllMocks();
  clearBookApiCache();
});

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

  it('returns null when Open Library doesn\'t know the book, without asking Google Books', async () => {
    const fetchMock = mockFetch([]);
    await expect(lookupIsbn('9780141439518')).resolves.toBeNull();
    expect(urls(fetchMock)).toEqual(['https://openlibrary.org/isbn/9780141439518.json']);
  });

  it('remembers a found book, so looking it up again makes no request', async () => {
    const fetchMock = mockFetch([['/isbn/', { ...olEdition, authors: [] }]]);
    const first = await lookupIsbn('9780141439518');
    const second = await lookupIsbn('978-0-14-143951-8');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks again after a miss, in case Open Library was briefly down', async () => {
    const fetchMock = mockFetch([]);
    await lookupIsbn('9780141439518');
    await lookupIsbn('9780141439518');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns null instead of throwing when the network fails', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(lookupIsbn('9780141439518')).resolves.toBeNull();
  });
});

/** What a search result needs before it can have a complete edition. */
const details = { isbn: ['0441013597', '9780441013593'], publisher: ['Ace'], publish_date: ['2005'], number_of_pages_median: 528 };

/** An edition with every detail search insists on. */
const fullEdition = {
  publishers: ['Ace'],
  publish_date: '2005',
  physical_format: 'Paperback',
  number_of_pages: 528,
  isbn_13: ['9780441013593'],
  isbn_10: ['0441013597'],
};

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
            { key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, edition_count: 120, cover_i: 99, ...details },
            { key: '/works/OL2W', title: 'Untitled', ...details },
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
    expect(url.searchParams.get('limit')).toBe('90');
  });

  it('asks for extra results to make up for incomplete ones, and passes the abort signal through', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [] }]]);
    const controller = new AbortController();
    await searchWorks('dune', { limit: 5, signal: controller.signal });
    expect(new URL(urls(fetchMock)[0]).searchParams.get('limit')).toBe('15');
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
        ({ ok: true, status: 200, json: async () => ({ docs: [{ key: '/works/OL27448W', title: 'The Lord of the Rings', ...details }] }) }) as Response,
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

  it.each([
    ['ISBN-13', { isbn: ['0441013597'] }],
    ['ISBN-10', { isbn: ['978-0441013593'] }],
    ['publisher', { publisher: undefined }],
    ['published date', { publish_date: [] }],
    ['page count', { number_of_pages_median: undefined }],
  ])('drops works with no %s on any edition', async (_field, missing) => {
    mockFetch([
      [
        '/search.json',
        { docs: [{ key: '/works/OL1W', title: 'Incomplete', ...details, ...missing }, { key: '/works/OL2W', title: 'Complete', ...details }] },
      ],
    ]);
    await expect(searchWorks('dune')).resolves.toEqual([expect.objectContaining({ title: 'Complete' })]);
  });

  it('asks for the details it checks, and keeps only as many results as the limit', async () => {
    const docs = Array.from({ length: 8 }, (_, i) => ({ key: `/works/OL${i}W`, title: `Dune ${i}`, ...details }));
    const fetchMock = mockFetch([['/search.json', { docs }]]);
    const works = await searchWorks('dune', { limit: 5 });
    expect(works.map((w) => w.title)).toEqual(['Dune 0', 'Dune 1', 'Dune 2', 'Dune 3', 'Dune 4']);
    expect(new URL(urls(fetchMock)[0]).searchParams.get('fields')).toContain('isbn,publisher,publish_date,number_of_pages_median');
  });

  it('caps the extra results it asks for', async () => {
    const fetchMock = mockFetch([['/search.json', { docs: [] }]]);
    await searchWorks('dune', { limit: 50 });
    expect(new URL(urls(fetchMock)[0]).searchParams.get('limit')).toBe('100');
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
            { key: '/books/OL1M', title: 'Dune', ...fullEdition },
            { key: '/books/OL2M', title: 'Dune', edition_name: 'Deluxe Edition', ...fullEdition },
          ],
        },
      ],
    ]);
    const editions = await getEditions('OL1W', ['Frank Herbert']);
    expect(editions.map((e) => e.edition_name)).toEqual([null, 'Deluxe Edition']);
    expect(editions[0].authors).toEqual(['Frank Herbert']);
  });

  it.each([
    ['format', { physical_format: undefined }],
    ['publisher', { publishers: [] }],
    ['published date', { publish_date: undefined }],
    ['page count', { number_of_pages: undefined }],
    ['ISBN-10', { isbn_10: undefined }],
    ['ISBN-13 or ISBN-10', { isbn_13: undefined, isbn_10: undefined }],
  ])('leaves out editions with no %s', async (_field, missing) => {
    mockFetch([
      [
        '/works/OL1W/editions.json',
        { entries: [{ key: '/books/OL1M', title: 'Incomplete', ...fullEdition, ...missing }, { key: '/books/OL2M', title: 'Complete', ...fullEdition }] },
      ],
    ]);
    await expect(getEditions('OL1W')).resolves.toEqual([expect.objectContaining({ title: 'Complete' })]);
  });

  it('counts an ISBN-10 as the ISBN-13 too, since one converts to the other', async () => {
    mockFetch([['/works/OL1W/editions.json', { entries: [{ key: '/books/OL1M', title: 'Dune', ...fullEdition, isbn_13: undefined }] }]]);
    await expect(getEditions('OL1W')).resolves.toEqual([expect.objectContaining({ isbn13: '9780441013593', isbn10: '0441013597' })]);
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
    await expect(getBookSeries({ work_key: 'OL82563W' })).resolves.toEqual({ key: 'OL1L', name: 'Harry Potter', position: '3' });
    expect(decodeURIComponent(urls(fetchMock)[0])).toContain('q=key:"/works/OL82563W"');
  });

  it('is null when the work isn’t linked to a series', async () => {
    mockFetch([['search.json', { docs: [{ key: '/works/OL1W', title: 'Guards! Guards!' }] }]]);
    await expect(getBookSeries({ work_key: 'OL1W' })).resolves.toBeNull();
  });

  it('is null without asking when there is no work to look up', async () => {
    const fetchMock = mockFetch([]);
    await expect(getBookSeries({ work_key: null })).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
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
    await expect(getSeriesWorks('OL1L')).resolves.toEqual([expect.objectContaining({ key: 'OL2W', title: 'Chamber', position: '2' })]);
    expect(decodeURIComponent(urls(fetchMock)[0])).toContain('q=series_key:OL1L');
  });
});

describe('when Open Library says to slow down', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  /** Answers 429 (with an optional Retry-After) the first `busy` times, then the book. */
  function busyThenOk(busy: number, retryAfter?: string) {
    let calls = 0;
    const fetchMock = jest.fn(async () => {
      calls += 1;
      if (calls <= busy) {
        return { ok: false, status: 429, headers: new Headers(retryAfter ? { 'Retry-After': retryAfter } : {}) } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ key: '/books/OL1M', title: 'Dune', isbn_13: ['9780441013593'] }) } as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  }

  it('waits and tries again', async () => {
    const fetchMock = busyThenOk(1);
    const result = lookupIsbn('9780441013593');
    await jest.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual(expect.objectContaining({ title: 'Dune' }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('waits as long as Retry-After says', async () => {
    const fetchMock = busyThenOk(1, '5');
    const result = lookupIsbn('9780441013593');
    await jest.advanceTimersByTimeAsync(4999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.not.toBeNull();
  });

  it('reports busy, not "not found", when it keeps saying so', async () => {
    const fetchMock = busyThenOk(99);
    const result = lookupIsbn('9780441013593');
    const settled = expect(result).rejects.toBeInstanceOf(OpenLibraryBusyError);
    await jest.advanceTimersByTimeAsync(10_000);
    await settled;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops waiting when the search is cancelled', async () => {
    const fetchMock = busyThenOk(99);
    const controller = new AbortController();
    const result = searchWorks('dune', { signal: controller.signal });
    await jest.advanceTimersByTimeAsync(0);
    controller.abort();
    await expect(result).rejects.toBeDefined();
    await jest.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('spaces out a burst of lookups to 3 a second', async () => {
    const fetchMock = mockFetch([['/isbn/', { key: '/books/OL1M', title: 'Dune' }]]);
    const isbns = ['9780441013593', '9780141439518', '9780306406157', '9780804429573', '9780140449136', '9780060935467'];
    isbns.forEach((isbn) => lookupIsbn(isbn));
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
