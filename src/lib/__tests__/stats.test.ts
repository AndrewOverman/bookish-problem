import { book, userBook } from '../../testing/fixtures';
import type { UserBook } from '../types';

import { byMonth, byYear, finishedOn, formatCount, formatShortCount, parseFinishDate, readBooks, summarize, yearsRead } from '../stats';

let n = 0;
function read(finished_at: string | null, page_count: number | null = 300, overrides: Partial<UserBook> = {}): UserBook {
  n += 1;
  return userBook({
    id: `copy-${n}`,
    reading_status: 'read',
    finished_at,
    books: book({ id: `book-${n}`, title: `Book ${n}`, page_count }),
    ...overrides,
  });
}

const library = [
  read('2024-03-10', 200),
  read('2024-12-31', 400),
  read('2026-01-05', 1000),
  read('2026-01-20', null),
  read('2026-07-04', 300),
  read(null, 500),
  userBook({ id: 'reading', reading_status: 'reading', finished_at: null }),
  userBook({ id: 'dnf', reading_status: 'did_not_finish', finished_at: '2026-02-01' }),
];

describe('finishedOn', () => {
  it('reads the year and month straight from the date, whatever the time zone', () => {
    expect(finishedOn({ finished_at: '2024-12-31' })).toEqual({ year: 2024, month: 12 });
    expect(finishedOn({ finished_at: '2024-12-31T23:30:00+00:00' })).toEqual({ year: 2024, month: 12 });
  });

  it.each([null, '', 'soon', '2024-13-01'])('ignores %p', (finished_at) => {
    expect(finishedOn({ finished_at })).toBeNull();
  });
});

describe('readBooks', () => {
  it('keeps only finished books, so Reading and Did not finish are left out', () => {
    expect(readBooks(library)).toHaveLength(6);
    expect(readBooks(library).every((i) => i.reading_status === 'read')).toBe(true);
  });
});

describe('summarize', () => {
  it('counts every finished book all time, including undated ones', () => {
    const s = summarize(library, 'all');
    expect(s.books).toBe(6);
    expect(s.pages).toBe(200 + 400 + 1000 + 300 + 500);
    expect(s.missingPages).toBe(1);
    expect(s.undated).toBe(1);
    expect(s.averagePages).toBe(Math.round(2400 / 5));
    expect(s.longest?.books.page_count).toBe(1000);
  });

  it('counts a year by when each book was finished', () => {
    const s = summarize(library, 2026);
    expect(s.books).toBe(3);
    expect(s.pages).toBe(1300);
    expect(s.missingPages).toBe(1);
    expect(s.undated).toBe(0);
    expect(s.averagePages).toBe(650);
  });

  it('includes a book finished on New Year’s Eve in that year', () => {
    expect(summarize(library, 2024)).toMatchObject({ books: 2, pages: 600 });
  });

  it('gives empty totals for a year with nothing read', () => {
    expect(summarize(library, 2025)).toEqual({
      books: 0,
      pages: 0,
      averagePages: null,
      missingPages: 0,
      undated: 0,
      longest: null,
    });
  });

  it('has no average or longest book when no page counts are known', () => {
    const s = summarize([read('2026-01-01', null)], 'all');
    expect(s).toMatchObject({ books: 1, pages: 0, averagePages: null, missingPages: 1, longest: null });
  });

  it('handles an empty library', () => {
    expect(summarize([], 'all')).toMatchObject({ books: 0, pages: 0, averagePages: null });
  });
});

describe('yearsRead', () => {
  it('lists years with a dated finished book, newest first', () => {
    expect(yearsRead(library)).toEqual([2026, 2024]);
  });
});

describe('byYear', () => {
  it('totals each year from the first to the last, with quiet years at zero', () => {
    expect(byYear(library)).toEqual([
      { label: '2024', books: 2, pages: 600 },
      { label: '2025', books: 0, pages: 0 },
      { label: '2026', books: 3, pages: 1300 },
    ]);
  });

  it('is empty when no finished book has a date', () => {
    expect(byYear([read(null)])).toEqual([]);
  });
});

describe('byMonth', () => {
  it('totals all twelve months of a year', () => {
    const months = byMonth(library, 2026);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ label: 'Jan', books: 2, pages: 1000 });
    expect(months[1]).toEqual({ label: 'Feb', books: 0, pages: 0 });
    expect(months[6]).toEqual({ label: 'Jul', books: 1, pages: 300 });
    expect(months.reduce((sum, m) => sum + m.books, 0)).toBe(summarize(library, 2026).books);
  });
});

describe('parseFinishDate', () => {
  const today = new Date(2026, 9, 13);

  it.each([
    ['2024-06-30', '2024-06-30'],
    [' 2024-6-3 ', '2024-06-03'],
    ['2024-06', '2024-06-01'],
    ['2026-10-13', '2026-10-13'],
  ])('reads %p as %p', (text, expected) => {
    expect(parseFinishDate(text, today)).toBe(expected);
  });

  it('clears the date when the field is emptied', () => {
    expect(parseFinishDate('  ', today)).toBeNull();
  });

  it.each(['2024-02-30', '2024-13-01', 'June 2024', '2024', '2026-10-14', '0999-01-01'])('rejects %p', (text) => {
    expect(parseFinishDate(text, today)).toBeUndefined();
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, '1,000'],
    [1234567, '1,234,567'],
  ])('formats %p as %p', (value, expected) => {
    expect(formatCount(value)).toBe(expected);
  });
});

describe('formatShortCount', () => {
  it.each([
    [0, '0'],
    [950, '950'],
    [1000, '1k'],
    [1234, '1.2k'],
    [9960, '10k'],
    [12345, '12k'],
    [999_600, '1M'],
    [1_500_000, '1.5M'],
  ])('shortens %p to %p', (value, expected) => {
    expect(formatShortCount(value)).toBe(expected);
  });
});
