import { book } from '../../testing/fixtures';
import { bookLook, spineAuthor } from '../bookshelf/bookLook';

describe('bookLook', () => {
  it('gives the same edition the same look every time', () => {
    expect(bookLook(book())).toEqual(bookLook(book()));
  });

  it('keys the look on the ISBN, not the row id', () => {
    expect(bookLook(book({ id: 'a' }))).toEqual(bookLook(book({ id: 'b' })));
  });

  it('falls back to the id, then the title, when there is no ISBN', () => {
    const noIsbn = book({ isbn13: null, page_count: null });
    expect(bookLook(noIsbn)).toEqual(bookLook({ ...noIsbn }));
    expect(() => bookLook(book({ isbn13: null, id: undefined as unknown as string }))).not.toThrow();
  });

  it('varies colours across a shelf', () => {
    const isbns = ['9780141439518', '9780451524935', '9780439708180', '9780061120084', '9780743273565', '9780316769488'];
    const cloths = new Set(isbns.map((isbn13) => bookLook(book({ isbn13 })).cloth));
    expect(cloths.size).toBeGreaterThan(2);
  });

  it.each([
    [1, 28],
    [100, 28],
    [240, 40],
    [480, 60],
    [5000, 60],
  ])('a %i-page book is %ipt thick (clamped to 28–60)', (page_count, thickness) => {
    expect(bookLook(book({ page_count })).thickness).toBe(thickness);
  });

  it('guesses a thickness within 30–43pt when the page count is unknown', () => {
    for (const isbn13 of ['9780141439518', '9780451524935', '9780439708180', '9780061120084']) {
      const { thickness } = bookLook(book({ isbn13, page_count: null }));
      expect(thickness).toBeGreaterThanOrEqual(30);
      expect(thickness).toBeLessThanOrEqual(43);
    }
  });

  it('keeps spine heights between 148 and 180pt in 8pt steps', () => {
    for (const isbn13 of ['9780141439518', '9780451524935', '9780439708180', '9780061120084', '9780743273565']) {
      const { height } = bookLook(book({ isbn13 }));
      expect(height).toBeGreaterThanOrEqual(148);
      expect(height).toBeLessThanOrEqual(180);
      expect((height - 148) % 8).toBe(0);
    }
  });

  it('always pairs the cloth with a foil colour', () => {
    const look = bookLook(book());
    expect(look.cloth).toMatch(/^#[0-9A-F]{6}$/i);
    expect(look.foil).toMatch(/^#[0-9A-F]{6}$/i);
    expect(look.foil).not.toBe(look.cloth);
  });
});

describe('spineAuthor', () => {
  it.each([
    [['Jane Austen'], 'Austen'],
    [['Ursula K. Le Guin'], 'Guin'],
    [['  Homer  '], 'Homer'],
    [['Terry Pratchett', 'Neil Gaiman'], 'Pratchett'],
    [[], ''],
  ])('%p prints as %p', (authors, expected) => {
    expect(spineAuthor(book({ authors }))).toBe(expected);
  });
});
