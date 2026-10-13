import type { SeriesInfo, SeriesWork } from './series';
import type { Edition, Work } from './types';

const OL = 'https://openlibrary.org';
const OL_COVERS = 'https://covers.openlibrary.org/b';
const GOOGLE = 'https://www.googleapis.com/books/v1/volumes';

/** Strips hyphens/spaces and converts a valid ISBN-10 to ISBN-13. Returns null for anything else. */
export function normalizeIsbn(raw: string): string | null {
  const s = raw.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return s;
  if (/^\d{9}[\dX]$/.test(s)) {
    const core = '978' + s.slice(0, 9);
    const sum = [...core].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
    return core + ((10 - (sum % 10)) % 10);
  }
  return null;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

const lastKeyPart = (key?: string) => (key ? key.split('/').pop()! : null);

type OLEdition = {
  key: string;
  title: string;
  subtitle?: string;
  publishers?: string[];
  publish_date?: string;
  edition_name?: string;
  physical_format?: string;
  number_of_pages?: number;
  covers?: number[];
  isbn_13?: string[];
  isbn_10?: string[];
  works?: { key: string }[];
  authors?: { key: string }[];
};

function fromOLEdition(e: OLEdition, authors: string[]): Edition {
  const cover = e.covers?.find((c) => c > 0);
  return {
    isbn13: e.isbn_13?.[0] ?? (e.isbn_10?.[0] ? normalizeIsbn(e.isbn_10[0]) : null),
    isbn10: e.isbn_10?.[0] ?? null,
    title: e.title,
    subtitle: e.subtitle ?? null,
    authors,
    publisher: e.publishers?.[0] ?? null,
    published_date: e.publish_date ?? null,
    edition_name: e.edition_name ?? null,
    format: e.physical_format ?? null,
    page_count: e.number_of_pages ?? null,
    cover_url: cover ? `${OL_COVERS}/id/${cover}-L.jpg` : null,
    work_key: lastKeyPart(e.works?.[0]?.key),
    open_library_key: lastKeyPart(e.key),
    google_books_id: null,
  };
}

async function authorNames(keys: { key: string }[] = []): Promise<string[]> {
  const names = await Promise.all(
    keys.slice(0, 3).map((a) => getJson<{ name: string }>(`${OL}${a.key}.json`).then((r) => r?.name)),
  );
  return names.filter((n): n is string => Boolean(n));
}

type GoogleVolume = {
  id: string;
  volumeInfo: {
    title: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    pageCount?: number;
    printType?: string;
    imageLinks?: { thumbnail?: string };
    industryIdentifiers?: { type: string; identifier: string }[];
  };
};

async function lookupGoogle(isbn13: string): Promise<Edition | null> {
  const data = await getJson<{ items?: GoogleVolume[] }>(`${GOOGLE}?q=isbn:${isbn13}`);
  const v = data?.items?.[0];
  if (!v) return null;
  const ids = v.volumeInfo.industryIdentifiers ?? [];
  return {
    isbn13: ids.find((i) => i.type === 'ISBN_13')?.identifier ?? isbn13,
    isbn10: ids.find((i) => i.type === 'ISBN_10')?.identifier ?? null,
    title: v.volumeInfo.title,
    subtitle: v.volumeInfo.subtitle ?? null,
    authors: v.volumeInfo.authors ?? [],
    publisher: v.volumeInfo.publisher ?? null,
    published_date: v.volumeInfo.publishedDate ?? null,
    edition_name: null,
    format: null,
    page_count: v.volumeInfo.pageCount ?? null,
    cover_url: v.volumeInfo.imageLinks?.thumbnail?.replace('http://', 'https://') ?? null,
    work_key: null,
    open_library_key: null,
    google_books_id: v.id,
  };
}

/** Looks up one exact edition by ISBN: Open Library first, Google Books as a fallback. */
export async function lookupIsbn(raw: string): Promise<Edition | null> {
  const isbn = normalizeIsbn(raw);
  if (!isbn) return null;
  const ol = await getJson<OLEdition>(`${OL}/isbn/${isbn}.json`).catch(() => null);
  if (ol) {
    const edition = fromOLEdition(ol, await authorNames(ol.authors));
    if (!edition.isbn13) edition.isbn13 = isbn;
    if (!edition.cover_url) edition.cover_url = `${OL_COVERS}/isbn/${isbn}-L.jpg?default=false`;
    return edition;
  }
  return lookupGoogle(isbn).catch(() => null);
}

type OLSearchDoc = {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  edition_count?: number;
  cover_i?: number;
};

/** Work-level summaries of its editions' details, used only to tell whether any edition can be complete. */
type OLSearchDetailsDoc = OLSearchDoc & {
  isbn?: string[];
  publisher?: string[];
  publish_date?: string[];
  number_of_pages_median?: number;
};

/**
 * Whether an edition has every detail search insists on: format, publisher, published date,
 * page count, ISBN-13 and ISBN-10. Editions missing any of them are left out of search.
 */
export function hasCompleteDetails(e: Edition): boolean {
  return Boolean(e.format && e.publisher && e.published_date && e.page_count && e.isbn13 && e.isbn10);
}

/**
 * Whether a search result could have a complete edition. Search returns works, and Open Library
 * only summarises their editions here (format isn't included at all), so this drops a work only
 * when no edition can pass: no publisher, date, page count, ISBN-13 or ISBN-10 on any of them.
 * The editions screen then applies the full check to each edition.
 */
function mayHaveCompleteEdition(d: OLSearchDetailsDoc): boolean {
  const isbns = (d.isbn ?? []).map((i) => i.replace(/[^0-9Xx]/g, ''));
  return Boolean(
    d.publisher?.length &&
      d.publish_date?.length &&
      d.number_of_pages_median &&
      isbns.some((i) => i.length === 13) &&
      isbns.some((i) => i.length === 10),
  );
}

/** Asks Open Library for more works than shown, since some get dropped for missing details. */
const SEARCH_OVERFETCH = 3;
const SEARCH_MAX_FETCH = 100;

type SearchOptions = {
  /** Max results to return. */
  limit?: number;
  /** Treat the last word as a prefix ("harry pot" matches "Harry Potter"). For search-as-you-type. */
  prefix?: boolean;
  signal?: AbortSignal;
};

/**
 * Makes the last word also match as a prefix when it is a plain word of 3+ characters:
 * "lord of the rings" becomes "lord of the (rings OR rings*)".
 *
 * The exact word stays in the query because Open Library stems titles when indexing
 * ("rings" is stored as "ring") but never stems wildcard terms, so "rings*" alone
 * matches nothing once the last word is finished. Every word is required, so that
 * one dead word used to empty the whole result list for multi-word searches.
 */
function withPrefixWildcard(query: string): string {
  const match = /(^|\s)([\p{L}\p{N}]{3,})$/u.exec(query);
  if (!match) return query;
  const word = match[2];
  return `${query.slice(0, query.length - word.length)}(${word} OR ${word}*)`;
}

type OLSearchResponse = { docs: OLSearchDetailsDoc[] };

/** Searches works by title, author or ISBN, keeping only works that can have an edition with complete details. */
export async function searchWorks(query: string, { limit = 30, prefix = false, signal }: SearchOptions = {}): Promise<Work[]> {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  if (!trimmed) return [];
  const fields = 'key,title,author_name,first_publish_year,edition_count,cover_i,isbn,publisher,publish_date,number_of_pages_median';
  const fetchLimit = Math.min(limit * SEARCH_OVERFETCH, SEARCH_MAX_FETCH);
  const fetchDocs = (q: string) =>
    getJson<OLSearchResponse>(`${OL}/search.json?q=${encodeURIComponent(q)}&fields=${fields}&limit=${fetchLimit}`, signal);

  const prefixed = prefix ? withPrefixWildcard(trimmed) : trimmed;
  let data = await fetchDocs(prefixed);
  // Safety net: if the prefix version finds nothing, try the words exactly as typed.
  if (prefixed !== trimmed && !data?.docs?.length) data = await fetchDocs(trimmed);
  return (data?.docs ?? []).filter(mayHaveCompleteEdition).slice(0, limit).map(toWork);
}

/**
 * Lists the editions of a work that have complete details (see hasCompleteDetails):
 * where special, collector's and signed editions show up.
 */
export async function getEditions(workKey: string, authors: string[] = []): Promise<Edition[]> {
  const data = await getJson<{ entries: OLEdition[] }>(`${OL}/works/${encodeURIComponent(workKey)}/editions.json?limit=100`);
  return (data?.entries ?? []).map((e) => fromOLEdition(e, authors)).filter(hasCompleteDetails);
}

type OLSeriesDoc = OLSearchDoc & { series_key?: string[]; series_name?: string[]; series_position?: string[] };

const SERIES_FIELDS = 'key,title,author_name,first_publish_year,edition_count,cover_i,series_key,series_name,series_position';

function toWork(d: OLSearchDoc): Work {
  return {
    key: lastKeyPart(d.key)!,
    title: d.title,
    authors: d.author_name ?? [],
    firstPublishYear: d.first_publish_year ?? null,
    editionCount: d.edition_count ?? 0,
    coverUrl: d.cover_i ? `${OL_COVERS}/id/${d.cover_i}-M.jpg` : null,
  };
}

/**
 * The series Open Library links a book's work to, or null when it isn't linked to one.
 * Only linked series count: they carry a key that finds every other book in the series.
 */
export async function getBookSeries(book: { work_key: string | null }, signal?: AbortSignal): Promise<SeriesInfo | null> {
  if (!book.work_key) return null;
  const q = encodeURIComponent(`key:"/works/${book.work_key}"`);
  const data = await getJson<{ docs: OLSeriesDoc[] }>(`${OL}/search.json?q=${q}&fields=${SERIES_FIELDS}&limit=1`, signal);
  const doc = data?.docs?.[0];
  const key = doc?.series_key?.[0];
  if (!doc || !key) return null;
  return { key, name: doc.series_name?.[0] || key, position: doc.series_position?.[0] || null };
}

/** Every work in a linked series, with each one's place in that series. */
export async function getSeriesWorks(seriesKey: string, signal?: AbortSignal): Promise<SeriesWork[]> {
  const q = encodeURIComponent(`series_key:${seriesKey}`);
  const data = await getJson<{ docs: OLSeriesDoc[] }>(`${OL}/search.json?q=${q}&fields=${SERIES_FIELDS}&limit=100`, signal);
  return (data?.docs ?? []).map((d) => {
    // A work can be in several series; take its place in this one.
    const i = (d.series_key ?? []).indexOf(seriesKey);
    return { ...toWork(d), position: i >= 0 ? d.series_position?.[i] || null : null };
  });
}
