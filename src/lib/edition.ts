import { normalizeIsbn } from './bookApi';
import type { Edition } from './types';

const MAX_TEXT = 500;
const MAX_AUTHORS = 20;

function text(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function matching(value: unknown, pattern: RegExp): string | null {
  return typeof value === 'string' && pattern.test(value) ? value : null;
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Turns untrusted data (a URL parameter, an API response) into a well-formed Edition,
 * keeping only known fields. Returns null when there isn't at least a title.
 * Editions go into the shared catalogue that every user sees, so nothing else gets in.
 */
export function toEdition(value: unknown): Edition | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const title = text(v.title);
  if (!title) return null;
  const pages = v.page_count;
  return {
    isbn13: typeof v.isbn13 === 'string' ? normalizeIsbn(v.isbn13) : null,
    isbn10: matching(v.isbn10, /^\d{9}[\dX]$/),
    title,
    subtitle: text(v.subtitle),
    authors: Array.isArray(v.authors)
      ? v.authors.map((a) => text(a, 200)).filter((a): a is string => Boolean(a)).slice(0, MAX_AUTHORS)
      : [],
    publisher: text(v.publisher),
    published_date: text(v.published_date, 50),
    edition_name: text(v.edition_name),
    format: text(v.format, 100),
    page_count: typeof pages === 'number' && Number.isInteger(pages) && pages > 0 && pages < 100000 ? pages : null,
    cover_url: httpsUrl(v.cover_url),
    work_key: matching(v.work_key, /^OL\d+W$/),
    open_library_key: matching(v.open_library_key, /^OL\d+M$/),
    google_books_id: matching(v.google_books_id, /^[\w-]{1,64}$/),
  };
}

/** Reads the `edition` route parameter. Anyone can craft a link, so it is parsed defensively. */
export function parseEditionParam(raw: string | undefined): Edition | null {
  if (!raw) return null;
  try {
    return toEdition(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** An edition with its own name (deluxe, collector's, signed, anniversary...) counts as special. */
export function isSpecialEdition(edition: Edition): boolean {
  return Boolean(edition.edition_name);
}

/** The year an edition came out, from free-form dates like "1965", "June 1990" or "2005-03-01". */
export function publishedYear(edition: Edition): number | null {
  const match = edition.published_date?.match(/\b(\d{4})\b/);
  return match ? Number(match[1]) : null;
}

/** Oldest first; editions without a known year go last, in their original order. */
function byYear(a: Edition, b: Edition): number {
  return (publishedYear(a) ?? Infinity) - (publishedYear(b) ?? Infinity) || 0;
}

/**
 * Splits editions into standard and special. Standard editions are sorted oldest first;
 * special editions keep Open Library's order.
 */
export function groupEditions(editions: Edition[]): { standard: Edition[]; special: Edition[] } {
  return {
    standard: editions.filter((e) => !isSpecialEdition(e)).sort(byYear),
    special: editions.filter(isSpecialEdition),
  };
}
