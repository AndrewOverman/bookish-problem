import type { UserBook, Work } from './types';

/** The series a book belongs to. `key` is Open Library's series id when the work is linked to one. */
export type SeriesInfo = { name: string; position: string | null; key: string | null };

/** A work in a series, with its place in it ("3", "1.5") when Open Library knows. */
export type SeriesWork = Work & { position: string | null };

/**
 * Splits an edition's free-text series line into a name and a number. Open Library editions
 * write it many ways: "Discworld ; 3", "Harry Potter (2)", "Wheel of Time -- bk. 4",
 * "A Song of Ice and Fire, Book 2", "Mistborn #1", or just "Penguin Classics".
 */
export function parseSeriesText(text: string): SeriesInfo {
  const clean = text.replace(/\s+/g, ' ').trim();
  const match =
    /^(.*?)(?:\s*[,;:(#]|\s)[\s,;:(#-]*(?:\b(?:book|bk|vol|volume|v|no|number|part|pt)\.?\s*)?#?\s*(\d+(?:\.\d+)?)\)?\.?$/i.exec(clean);
  if (match && match[1].trim()) {
    return { name: tidyName(match[1]), position: String(Number(match[2])), key: null };
  }
  return { name: tidyName(clean), position: null, key: null };
}

/** Drops leftover punctuation and a trailing "series", which the app adds back where it reads better. */
function tidyName(name: string) {
  return name
    .replace(/[\s,;:(#-]+$/, '')
    .replace(/^\(|\)$/g, '')
    .replace(/\s+series$/i, '')
    .trim();
}

/** "Book 3" for a numbered place in a series, nothing otherwise. */
export function positionLabel(position: string | null): string | null {
  return position ? `Book ${position}` : null;
}

const order = (p: string | null) => {
  const n = p === null ? NaN : Number(p);
  return Number.isFinite(n) ? n : Infinity;
};

/**
 * Puts a series in reading order: numbered books first by number, then unnumbered ones by
 * year. Drops repeats of the same number (omnibuses and box sets share numbers with the
 * books they collect), keeping the work with the most editions, which is usually the book itself.
 */
export function sortSeries(works: SeriesWork[]): SeriesWork[] {
  const byPlace = new Map<string, SeriesWork>();
  const rest: SeriesWork[] = [];
  for (const w of works) {
    if (!w.position || !Number.isFinite(Number(w.position))) {
      rest.push(w);
      continue;
    }
    const place = String(Number(w.position));
    const seen = byPlace.get(place);
    if (!seen || w.editionCount > seen.editionCount) byPlace.set(place, { ...w, position: place });
  }
  const year = (w: Work) => w.firstPublishYear ?? Infinity;
  return [
    ...[...byPlace.values()].sort((a, b) => order(a.position) - order(b.position)),
    ...rest.sort((a, b) => year(a) - year(b)),
  ];
}

/**
 * The collector's own copies of books in the series, by work. When several editions of a
 * work are on the shelves, the one furthest along wins (Read beats Reading beats the rest).
 */
export function copiesByWork(copies: UserBook[]): Map<string, UserBook> {
  const rank = (c: UserBook) =>
    (c.shelf === 'library' ? 10 : 0) + ({ read: 3, reading: 2, did_not_finish: 1, want_to_read: 0 }[c.reading_status] ?? 0);
  const map = new Map<string, UserBook>();
  for (const c of copies) {
    const key = c.books.work_key;
    if (!key) continue;
    const seen = map.get(key);
    if (!seen || rank(c) > rank(seen)) map.set(key, c);
  }
  return map;
}

/**
 * Once the collector has finished a book in the series, the first one in order they haven't
 * finished is the one to read next. Null before they've read any, or once they've read them all.
 */
export function nextToRead(works: SeriesWork[], copies: Map<string, UserBook>): string | null {
  const read = (w: SeriesWork) => copies.get(w.key)?.reading_status === 'read';
  if (!works.some(read)) return null;
  return works.find((w) => !read(w))?.key ?? null;
}
