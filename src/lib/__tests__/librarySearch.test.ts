import { book, userBook } from '../../testing/fixtures';
import { authorKey, matchesQuery, sortBooks, titleKey } from '../librarySearch';

const copy = (id: string, title: string, author: string, extra: Parameters<typeof userBook>[0] = {}) =>
  userBook({ id, ...extra, books: book({ id: `b-${id}`, title, authors: [author] }) });

describe('library search', () => {
  const jane = copy('1', 'Jane Eyre', 'Charlotte Brontë', { tags: ['classic', 'favourite'] });
  const hobbit = copy('2', 'The Hobbit', 'J. R. R. Tolkien');

  it('matches title, author and tag, ignoring case and accents', () => {
    expect(matchesQuery(jane, 'EYRE')).toBe(true);
    expect(matchesQuery(jane, 'bronte')).toBe(true);
    expect(matchesQuery(jane, 'favourite')).toBe(true);
    expect(matchesQuery(hobbit, 'favourite')).toBe(false);
  });

  it('needs every word typed, in any order', () => {
    expect(matchesQuery(hobbit, 'tolkien hobbit')).toBe(true);
    expect(matchesQuery(hobbit, 'tolkien dune')).toBe(false);
  });

  it('matches everything when the box is blank', () => {
    expect(matchesQuery(hobbit, '   ')).toBe(true);
  });
});

describe('library sort', () => {
  const a = copy('a', 'The Hobbit', 'J. R. R. Tolkien', { rating: 4, finished_at: '2025-07-11', added_at: '2026-01-01' });
  const b = copy('b', 'A Wizard of Earthsea', 'Ursula K. Le Guin', { rating: null, finished_at: null, added_at: '2026-03-01' });
  const c = copy('c', 'Circe', 'Madeline Miller', { rating: 5, finished_at: '2026-05-14', added_at: '2025-12-01' });
  const ids = (list: { id: string }[]) => list.map((i) => i.id).join('');

  it('files titles without "The" or "A"', () => {
    expect(titleKey('The Hobbit')).toBe('hobbit');
    expect(ids(sortBooks([a, b, c], 'title'))).toBe('cab');
  });

  it('sorts authors by surname, keeping particles like "Le"', () => {
    expect(authorKey(['Ursula K. Le Guin'])).toBe('le guin ursula k.');
    expect(ids(sortBooks([a, b, c], 'author'))).toBe('bca');
  });

  it('puts the highest rated first and unrated last', () => {
    expect(ids(sortBooks([b, a, c], 'rating'))).toBe('cab');
  });

  it('puts the newest finish first and unfinished last', () => {
    expect(ids(sortBooks([b, a, c], 'finished'))).toBe('cab');
  });

  it('puts the newest added first', () => {
    expect(ids(sortBooks([a, b, c], 'added'))).toBe('bac');
  });

  it('keeps the loaded order for recently changed, without touching the original list', () => {
    const list = [c, a, b];
    expect(ids(sortBooks(list, 'changed'))).toBe('cab');
    sortBooks(list, 'title');
    expect(ids(list)).toBe('cab');
  });
});
