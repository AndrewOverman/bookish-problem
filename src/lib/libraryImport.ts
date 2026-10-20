import { isbn10From13, isbnCoverUrl, normalizeIsbn } from './bookApi';
import { parseCsvRecords } from './csv';
import { toEdition } from './edition';
import { supabase } from './supabase';
import { MAX_TAG_LENGTH, MAX_TAGS, normalizeTag } from './tags';
import { READING_STATUS_LABELS, type Book, type Edition, type ReadingStatus, type Shelf } from './types';

export type ImportSource = 'goodreads' | 'storygraph' | 'bookish';

export const SOURCE_NAMES: Record<ImportSource, string> = {
  goodreads: 'Goodreads',
  storygraph: 'The StoryGraph',
  bookish: 'Bookish Problem',
};

/** One book from an import file, ready to put on a shelf. */
export type ImportRow = {
  edition: Edition;
  shelf: Shelf;
  status: ReadingStatus;
  rating: number | null;
  started_at: string | null;
  finished_at: string | null;
  tags: string[];
  notes: string | null;
  /** Goodreads and StoryGraph "to-read": placed on the shelf the person picks. */
  toRead: boolean;
};

export type ParsedImport = { source: ImportSource; rows: ImportRow[]; skipped: number };

/** Which app a CSV export came from, from its header row. */
export function detectSource(headers: string[]): ImportSource | null {
  const has = (...names: string[]) => names.every((n) => headers.includes(n));
  if (has('Book Id', 'Exclusive Shelf')) return 'goodreads';
  if (has('ISBN/UID', 'Read Status')) return 'storygraph';
  if (has('Title', 'ISBN-13', 'Shelf', 'Status')) return 'bookish';
  return null;
}

/** Goodreads wraps ISBNs as ="0141439513" so spreadsheets keep the leading zero. */
const cleanIsbn = (v: string | undefined) => (v ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();

/** "2023/05/01", "2023-05-01" → "2023-05-01"; anything else → null. */
export function isoDate(v: string | undefined): string | null {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec((v ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Whole stars from 1 to 5, or null. StoryGraph allows quarter stars, which round. */
function stars(v: string | undefined): number | null {
  const n = Math.round(Number((v ?? '').trim()));
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

const int = (v: string | undefined) => {
  const n = Number((v ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Tags that fit the app's rules: trimmed, at most 30 characters, no repeats, at most 10. */
export function cleanTags(raw: string[]): string[] {
  const out: string[] = [];
  for (const t of raw) {
    const tag = normalizeTag(t).slice(0, MAX_TAG_LENGTH).trim();
    if (tag && !out.some((o) => o.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

function edition(fields: {
  title: string;
  authors: string[];
  isbn: string;
  publisher?: string;
  year?: string;
  pages?: string;
  format?: string;
  subtitle?: string;
  edition?: string;
}): Edition | null {
  const isbn13 = fields.isbn ? normalizeIsbn(fields.isbn) : null;
  return toEdition({
    title: fields.title,
    subtitle: fields.subtitle,
    authors: fields.authors,
    publisher: fields.publisher,
    published_date: fields.year,
    page_count: int(fields.pages),
    format: fields.format,
    edition_name: fields.edition,
    isbn13,
    isbn10: fields.isbn.length === 10 ? fields.isbn : isbn13 ? isbn10From13(isbn13) : null,
    cover_url: isbn13 ? isbnCoverUrl(isbn13) : null,
  });
}

function statusFromShelfName(name: string): ReadingStatus {
  const n = name.toLowerCase();
  if (n === 'read') return 'read';
  if (n === 'currently-reading' || n === 'paused') return 'reading';
  if (/did-?not-?finish|^dnf$|abandon/.test(n)) return 'did_not_finish';
  return 'want_to_read';
}

const GOODREADS_BUILT_IN = ['read', 'currently-reading', 'to-read'];

function fromGoodreads(r: Record<string, string>): ImportRow | null {
  const isbn = cleanIsbn(r.ISBN13) || cleanIsbn(r.ISBN);
  const e = edition({
    title: r.Title,
    authors: [r.Author, ...(r['Additional Authors'] ?? '').split(',')].map((a) => a?.trim()).filter(Boolean),
    isbn,
    publisher: r.Publisher,
    year: r['Year Published'] || r['Original Publication Year'],
    pages: r['Number of Pages'],
    format: r.Binding,
  });
  if (!e) return null;
  const exclusive = (r['Exclusive Shelf'] ?? '').trim();
  const status = statusFromShelfName(exclusive);
  const shelves = (r.Bookshelves ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const owned = (int(r['Owned Copies']) ?? 0) > 0;
  return {
    edition: e,
    shelf: 'library',
    status,
    rating: stars(r['My Rating']),
    started_at: null,
    finished_at: isoDate(r['Date Read']),
    tags: cleanTags(shelves.filter((s) => s !== exclusive && !GOODREADS_BUILT_IN.includes(s)).map((s) => s.replace(/-/g, ' '))),
    notes: r['Private Notes']?.trim() || r['My Review']?.trim() || null,
    toRead: exclusive === 'to-read' && !owned,
  };
}

function fromStoryGraph(r: Record<string, string>): ImportRow | null {
  const e = edition({
    title: r.Title,
    authors: (r.Authors ?? '').split(',').map((a) => a.trim()).filter(Boolean),
    isbn: cleanIsbn(r['ISBN/UID']),
    format: r.Format ? r.Format[0].toUpperCase() + r.Format.slice(1) : undefined,
  });
  if (!e) return null;
  const readStatus = (r['Read Status'] ?? '').trim();
  // "2023/01/02-2023/02/03", several readings separated by commas: the last one counts.
  const lastReading = (r['Dates Read'] ?? '').split(',').pop() ?? '';
  const [started] = lastReading.split('-');
  return {
    edition: e,
    shelf: 'library',
    status: statusFromShelfName(readStatus),
    rating: stars(r['Star Rating']),
    started_at: isoDate(started),
    finished_at: isoDate(r['Last Date Read']),
    tags: cleanTags((r.Tags ?? '').split(',')),
    notes: r.Review?.trim() || null,
    toRead: readStatus === 'to-read' && (r['Owned?'] ?? '').trim().toLowerCase() !== 'yes',
  };
}

const STATUS_BY_LABEL = Object.fromEntries(
  Object.entries(READING_STATUS_LABELS).map(([k, v]) => [v.toLowerCase(), k as ReadingStatus]),
);

function fromBookish(r: Record<string, string>): ImportRow | null {
  const e = edition({
    title: r.Title,
    subtitle: r.Subtitle,
    authors: (r.Authors ?? '').split(';').map((a) => a.trim()).filter(Boolean),
    isbn: cleanIsbn(r['ISBN-13']) || cleanIsbn(r['ISBN-10']),
    publisher: r.Publisher,
    year: r.Published,
    pages: r.Pages,
    format: r.Format,
    edition: r.Edition,
  });
  if (!e) return null;
  return {
    edition: e,
    shelf: (r.Shelf ?? '').trim().toLowerCase() === 'wishlist' ? 'wishlist' : 'library',
    // A status of the person's own comes back as Want to read; their own statuses aren't recreated.
    status: STATUS_BY_LABEL[(r.Status ?? '').trim().toLowerCase()] ?? 'want_to_read',
    rating: stars(r.Rating),
    started_at: isoDate(r.Started),
    finished_at: isoDate(r.Finished),
    tags: cleanTags((r.Tags ?? '').split(';')),
    notes: r.Notes?.trim() || null,
    toRead: false,
  };
}

/** Reads an export from Goodreads, The StoryGraph or this app. Rows without a title are skipped. */
export function parseImport(text: string): ParsedImport {
  const { headers, records } = parseCsvRecords(text);
  const source = detectSource(headers);
  if (!source) {
    throw new Error('This doesn’t look like a Goodreads, StoryGraph or Bookish Problem export. Check you picked the CSV file.');
  }
  const read = source === 'goodreads' ? fromGoodreads : source === 'storygraph' ? fromStoryGraph : fromBookish;
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const r of records) {
    const row = read(r);
    if (row) rows.push(row);
    else skipped += 1;
  }
  return { source, rows, skipped };
}

export type ImportResult = { added: number; alreadyHad: number; failed: number };

const CHUNK = 100;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Book ids for these ISBNs that this user already has: rows they added, or copies on their shelves. */
async function knownIds(userId: string, isbns: string[]): Promise<Map<string, string>> {
  const known = new Map<string, string>();
  const shelved = await supabase
    .from('user_books')
    .select('book_id, books!inner(isbn13)')
    .eq('user_id', userId)
    .in('books.isbn13', isbns);
  ((shelved.data ?? []) as unknown as { book_id: string; books: { isbn13: string } }[]).forEach((r) =>
    known.set(r.books.isbn13, r.book_id),
  );
  const added = await supabase.from('books').select('id, isbn13').eq('added_by', userId).in('isbn13', isbns);
  ((added.data ?? []) as Pick<Book, 'id' | 'isbn13'>[]).forEach((b) => {
    if (!known.has(b.isbn13!)) known.set(b.isbn13!, b.id);
  });
  return known;
}

/**
 * Finds or adds each edition among the user's own catalogue rows, in batches. Returns book ids
 * in row order. Other people's rows are never reused, so nobody else decides what a book says.
 */
async function catalogIds(userId: string, editions: Edition[]): Promise<(string | null)[]> {
  const ids: (string | null)[] = editions.map(() => null);
  const byIsbn = new Map<string, number[]>();
  editions.forEach((e, i) => {
    if (e.isbn13) byIsbn.set(e.isbn13, [...(byIsbn.get(e.isbn13) ?? []), i]);
  });

  for (const isbns of chunks([...byIsbn.keys()])) {
    const known = await knownIds(userId, isbns);
    const missing = isbns.filter((i) => !known.has(i));
    if (missing.length) {
      const inserted = await supabase
        .from('books')
        .insert(missing.map((i) => editions[byIsbn.get(i)![0]]))
        .select('id, isbn13');
      if (inserted.error) {
        // Added meanwhile (say, from another device); look them up again.
        (await knownIds(userId, missing)).forEach((id, isbn) => known.set(isbn, id));
      } else {
        ((inserted.data ?? []) as Pick<Book, 'id' | 'isbn13'>[]).forEach((b) => known.set(b.isbn13!, b.id));
      }
    }
    isbns.forEach((isbn) => byIsbn.get(isbn)!.forEach((i) => (ids[i] = known.get(isbn) ?? null)));
  }

  // Books without an ISBN can't be matched, so each one is new.
  const noIsbn = editions.map((e, i) => (e.isbn13 ? -1 : i)).filter((i) => i >= 0);
  for (const part of chunks(noIsbn)) {
    const inserted = await supabase.from('books').insert(part.map((i) => editions[i])).select('id');
    ((inserted.data ?? []) as { id: string }[]).forEach((b, k) => (ids[part[k]] = b.id));
  }
  return ids;
}

/**
 * Adds imported books to the person's shelves. Books they already have are left exactly as
 * they are. Goes in batches of 100 and reports progress as a fraction from 0 to 1.
 */
export async function importLibrary(
  userId: string,
  rows: ImportRow[],
  toReadShelf: Shelf,
  onProgress: (fraction: number) => void = () => {},
): Promise<ImportResult> {
  const result: ImportResult = { added: 0, alreadyHad: 0, failed: 0 };
  const total = rows.length;
  let done = 0;

  for (const part of chunks(rows)) {
    const ids = await catalogIds(userId, part.map((r) => r.edition));
    const pairs = part.map((row, i) => ({ row, bookId: ids[i] })).filter((p) => {
      if (!p.bookId) result.failed += 1;
      return !!p.bookId;
    });

    const existing = await supabase
      .from('user_books')
      .select('book_id')
      .eq('user_id', userId)
      .in('book_id', pairs.map((p) => p.bookId!));
    const had = new Set(((existing.data ?? []) as { book_id: string }[]).map((r) => r.book_id));

    const seen = new Set<string>();
    const fresh = pairs.filter((p) => {
      if (had.has(p.bookId!) || seen.has(p.bookId!)) {
        result.alreadyHad += 1;
        return false;
      }
      seen.add(p.bookId!);
      return true;
    });

    if (fresh.length) {
      const { error } = await supabase.from('user_books').insert(
        fresh.map(({ row, bookId }) => ({
          user_id: userId,
          book_id: bookId,
          shelf: row.toRead ? toReadShelf : row.shelf,
          reading_status: row.status,
          rating: row.rating,
          started_at: row.started_at,
          finished_at: row.finished_at,
          tags: row.tags,
          notes: row.notes,
        })),
      );
      if (error) result.failed += fresh.length;
      else result.added += fresh.length;
    }

    done += part.length;
    onProgress(total ? done / total : 1);
  }
  return result;
}
