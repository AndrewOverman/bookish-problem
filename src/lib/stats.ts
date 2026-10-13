import type { UserBook } from './types';

/** Either a calendar year or the reader's whole history. */
export type StatsScope = number | 'all';

export type Period = { label: string; books: number; pages: number };

export type Summary = {
  books: number;
  pages: number;
  /** Mean length of the books that have a page count, rounded; null when none do. */
  averagePages: number | null;
  /** Books counted above whose edition has no page count, so `pages` is an undercount. */
  missingPages: number;
  /** Read books with no finish date. They count toward all-time totals only. */
  undated: number;
  longest: UserBook | null;
};

export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Year and month (1-12) of a finish date. Read straight from the "YYYY-MM-DD" string
 * so a book finished on 31 December never slips into the next year in another time zone.
 */
export function finishedOn(item: Pick<UserBook, 'finished_at'>): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})/.exec(item.finished_at ?? '');
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null;
}

/** Books the reader has finished, on any shelf. "Did not finish" doesn't count. */
export function readBooks(items: UserBook[]): UserBook[] {
  return items.filter((i) => i.reading_status === 'read');
}

function pagesOf(item: UserBook): number | null {
  const pages = item.books?.page_count;
  return typeof pages === 'number' && pages > 0 ? pages : null;
}

function inScope(item: UserBook, scope: StatsScope): boolean {
  return scope === 'all' || finishedOn(item)?.year === scope;
}

export function summarize(items: UserBook[], scope: StatsScope): Summary {
  const read = readBooks(items);
  const counted = read.filter((i) => inScope(i, scope));
  let pages = 0;
  let withPages = 0;
  let longest: UserBook | null = null;
  for (const item of counted) {
    const p = pagesOf(item);
    if (p === null) continue;
    pages += p;
    withPages += 1;
    if (!longest || p > (pagesOf(longest) ?? 0)) longest = item;
  }
  return {
    books: counted.length,
    pages,
    averagePages: withPages ? Math.round(pages / withPages) : null,
    missingPages: counted.length - withPages,
    undated: scope === 'all' ? read.filter((i) => !finishedOn(i)).length : 0,
    longest,
  };
}

/** Years with a dated finished book, newest first. */
export function yearsRead(items: UserBook[]): number[] {
  const years = new Set<number>();
  for (const item of readBooks(items)) {
    const on = finishedOn(item);
    if (on) years.add(on.year);
  }
  return [...years].sort((a, b) => b - a);
}

/** Totals for every year from the first to the last with a finished book, oldest first. Quiet years show as 0. */
export function byYear(items: UserBook[]): Period[] {
  const years = yearsRead(items);
  if (!years.length) return [];
  const first = years[years.length - 1];
  const periods: Period[] = [];
  for (let year = first; year <= years[0]; year++) periods.push({ label: String(year), books: 0, pages: 0 });
  for (const item of readBooks(items)) {
    const on = finishedOn(item);
    if (!on) continue;
    const period = periods[on.year - first];
    period.books += 1;
    period.pages += pagesOf(item) ?? 0;
  }
  return periods;
}

/** Totals for each month of one year, January first. */
export function byMonth(items: UserBook[], year: number): Period[] {
  const periods = MONTH_LABELS.map((label) => ({ label, books: 0, pages: 0 }));
  for (const item of readBooks(items)) {
    const on = finishedOn(item);
    if (on?.year !== year) continue;
    periods[on.month - 1].books += 1;
    periods[on.month - 1].pages += pagesOf(item) ?? 0;
  }
  return periods;
}

/**
 * Turns what someone typed as a finish date into "YYYY-MM-DD".
 * Accepts a full date or just a year and month (saved as the 1st). Empty clears the date.
 * Returns undefined when the text isn't a real date, or is in the future.
 */
export function parseFinishDate(text: string, today = new Date()): string | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const match = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(value);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 1)];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  const iso = date.toISOString().slice(0, 10);
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return iso > todayIso || year < 1000 ? undefined : iso;
}

/** 12345 → "12,345". Intl isn't on every Hermes build, so group the digits by hand. */
export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A count short enough for a narrow bar: 950, 1.2k, 12k, 1.5M. */
export function formatShortCount(n: number): string {
  const r = Math.round(n);
  if (r < 1000) return String(r);
  const [value, suffix] = r < 1e6 ? [r / 1e3, 'k'] : [r / 1e6, 'M'];
  const shown = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  if (suffix === 'k' && shown >= 1000) return '1M';
  return `${shown}${suffix}`;
}
