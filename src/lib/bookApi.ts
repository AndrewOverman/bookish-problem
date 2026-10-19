import { Platform } from 'react-native';

import { SUPPORT_EMAIL } from './legal';
import { createRateLimiter, sleep } from './rateLimit';
import type { SeriesInfo, SeriesWork } from './series';
import type { Edition, Work } from './types';

// Book data comes from Open Library alone. Google Books was a fallback, but its terms don't
// allow charging for an app that uses it, which Plus does.
const OL = 'https://openlibrary.org';
const OL_COVERS = 'https://covers.openlibrary.org/b';

/**
 * Open Library asks apps to say who they are, with a contact email, so it can get in touch rather
 * than block heavy use; identified apps also get 3 requests a second instead of 1. Browsers don't
 * let pages set User-Agent, so only the phone apps send it.
 */
const USER_AGENT = `BookishProblem/1.0 (${SUPPORT_EMAIL ?? 'https://github.com/AndrewOverman/bookish-problem'})`;
const HEADERS: Record<string, string> = {
  Accept: 'application/json',
  ...(Platform.OS === 'web' ? {} : { 'User-Agent': USER_AGENT }),
};

/** Open Library's limit for an identified app. Every call shares it, so a bulk-add scan can't go over. */
const OL_PER_SECOND = 3;
let olTurn = createRateLimiter(OL_PER_SECOND);

/** When Open Library says to slow down (429): tries again this many times, waiting longer each time. */
const BUSY_RETRIES = 2;
const BUSY_WAIT_MS = 2000;
const BUSY_MAX_WAIT_MS = 10_000;

/** Open Library kept saying to slow down. Unlike "not found", trying again later can work. */
export class OpenLibraryBusyError extends Error {
  constructor() {
    super('Open Library is busy. Try again in a moment.');
    this.name = 'OpenLibraryBusyError';
  }
}

/** How long to wait before retrying: Open Library's Retry-After when it sends one, within reason. */
function busyWait(res: Response, attempt: number): number {
  const seconds = Number(res.headers?.get('Retry-After'));
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : BUSY_WAIT_MS * 2 ** attempt;
  return Math.min(ms, BUSY_MAX_WAIT_MS);
}

/**
 * Answers already fetched this session, so going back and forth between a search, a book and
 * its editions doesn't ask Open Library again. Small and short-lived: data can change upstream.
 */
const CACHE_LIMIT = 200;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

/** For tests: forget cached answers and start with a fresh request allowance. */
export function clearBookApiCache() {
  cache.clear();
  olTurn = createRateLimiter(OL_PER_SECOND);
}

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  // Failures and misses aren't kept, so the next try asks again.
  value.then(
    (v) => {
      if (v == null || (Array.isArray(v) && v.length === 0)) cache.delete(key);
    },
    () => cache.delete(key),
  );
  return value;
}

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

/** The ISBN-10 for a 978 ISBN-13, which shops like Amazon still use. Null for 979s. */
export function isbn10From13(isbn13: string): string | null {
  if (!/^978\d{10}$/.test(isbn13)) return null;
  const core = isbn13.slice(3, 12);
  const sum = [...core].reduce((acc, d, i) => acc + Number(d) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return core + (check === 10 ? 'X' : String(check));
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    await olTurn(signal);
    const res = await fetch(url, { headers: HEADERS, signal });
    if (res.status === 429) {
      if (attempt >= BUSY_RETRIES) throw new OpenLibraryBusyError();
      await sleep(busyWait(res, attempt), signal);
      continue;
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  }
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

/** Looks up one exact edition by ISBN on Open Library. Null when it doesn't know it or can't be reached. */
export async function lookupIsbn(raw: string): Promise<Edition | null> {
  const isbn = normalizeIsbn(raw);
  if (!isbn) return null;
  return cached(`isbn:${isbn}`, async () => {
    // A busy Open Library isn't "not found": callers show it as a failure that can be retried.
    const ol = await getJson<OLEdition>(`${OL}/isbn/${isbn}.json`).catch((e) => {
      if (e instanceof OpenLibraryBusyError) throw e;
      return null;
    });
    if (!ol) return null;
    const edition = fromOLEdition(ol, await authorNames(ol.authors));
    if (!edition.isbn13) edition.isbn13 = isbn;
    if (!edition.cover_url) edition.cover_url = isbnCoverUrl(isbn);
    return edition;
  }).then((e) => (e ? { ...e, authors: [...e.authors] } : null));
}

/** Open Library's cover for an ISBN, which shows nothing (rather than a blank image) when it has none. */
export const isbnCoverUrl = (isbn13: string) => `${OL_COVERS}/isbn/${isbn13}-L.jpg?default=false`;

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
  const entries = await cached(`editions:${workKey}`, () =>
    getJson<{ entries: OLEdition[] }>(`${OL}/works/${encodeURIComponent(workKey)}/editions.json?limit=100`).then(
      (data) => data?.entries ?? [],
    ),
  );
  return entries.map((e) => fromOLEdition(e, authors)).filter(hasCompleteDetails);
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
