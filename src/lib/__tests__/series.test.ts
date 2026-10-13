import { userBook, book } from '../../testing/fixtures';
import { copiesByWork, nextToRead, parseSeriesText, positionLabel, sortSeries, type SeriesWork } from '../series';

const work = (key: string, position: string | null, extra: Partial<SeriesWork> = {}): SeriesWork => ({
  key,
  title: key,
  authors: [],
  firstPublishYear: null,
  editionCount: 1,
  coverUrl: null,
  position,
  ...extra,
});

describe('parseSeriesText', () => {
  it.each([
    ['Discworld ; 3', 'Discworld', '3'],
    ['Harry Potter (2)', 'Harry Potter', '2'],
    ['Wheel of Time -- bk. 4', 'Wheel of Time', '4'],
    ['A Song of Ice and Fire, Book 2', 'A Song of Ice and Fire', '2'],
    ['Mistborn #1', 'Mistborn', '1'],
    ['Discworld series ; 03.', 'Discworld', '3'],
    ['His Dark Materials, v. 2', 'His Dark Materials', '2'],
    ['Foundation 1.5', 'Foundation', '1.5'],
  ])('reads %p as %p, number %p', (text, name, position) => {
    expect(parseSeriesText(text)).toEqual({ name, position, key: null });
  });

  it.each(['Penguin Classics', 'Catch-22'])('keeps %p whole when it has no separate number', (text) => {
    expect(parseSeriesText(text)).toEqual({ name: text, position: null, key: null });
  });
});

describe('positionLabel', () => {
  it('labels a place in the series', () => {
    expect(positionLabel('3')).toBe('Book 3');
    expect(positionLabel(null)).toBeNull();
  });
});

describe('sortSeries', () => {
  it('puts numbered books in order, then the rest by year', () => {
    const sorted = sortSeries([
      work('c', '10'),
      work('extra-new', null, { firstPublishYear: 2010 }),
      work('a', '2'),
      work('extra-old', null, { firstPublishYear: 1990 }),
      work('half', '1.5'),
      work('b', '1'),
    ]);
    expect(sorted.map((w) => w.key)).toEqual(['b', 'half', 'a', 'c', 'extra-old', 'extra-new']);
  });

  it('keeps one book per number, the one with the most editions', () => {
    const sorted = sortSeries([work('box set', '1', { editionCount: 2 }), work('the book', '01', { editionCount: 90 })]);
    expect(sorted).toEqual([expect.objectContaining({ key: 'the book', position: '1' })]);
  });
});

describe('copiesByWork and nextToRead', () => {
  const copy = (id: string, workKey: string, extra: Parameters<typeof userBook>[0] = {}) =>
    userBook({ id, books: book({ work_key: workKey }), ...extra });
  const series = [work('W1', '1'), work('W2', '2'), work('W3', '3')];

  it('prefers the copy furthest along when two editions of a book are shelved', () => {
    const map = copiesByWork([
      copy('wish', 'W1', { shelf: 'wishlist' }),
      copy('read', 'W1', { reading_status: 'read' }),
      copy('other', 'W2'),
    ]);
    expect(map.get('W1')?.id).toBe('read');
    expect(map.get('W2')?.id).toBe('other');
  });

  it('suggests the first unread book once one has been read', () => {
    const map = copiesByWork([copy('1', 'W1', { reading_status: 'read' }), copy('3', 'W3', { reading_status: 'read' })]);
    expect(nextToRead(series, map)).toBe('W2');
  });

  it('suggests nothing before any are read, or after all are', () => {
    expect(nextToRead(series, copiesByWork([copy('1', 'W1')]))).toBeNull();
    const all = copiesByWork(series.map((w) => copy(w.key, w.key, { reading_status: 'read' })));
    expect(nextToRead(series, all)).toBeNull();
  });
});
