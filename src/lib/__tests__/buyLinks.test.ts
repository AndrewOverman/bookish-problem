import { availableStores, buyUrl } from '../buyLinks';

const IDS = { bookshop: 'shop 1', amazon: 'tag-20' };
const book = { isbn13: '9780141439518', isbn10: null };

describe('buyLinks', () => {
  it('offers only stores with an id, Bookshop.org first', () => {
    expect(availableStores(IDS)).toEqual(['bookshop', 'amazon']);
    expect(availableStores({ bookshop: ' ', amazon: 'tag-20' })).toEqual(['amazon']);
    expect(availableStores({ bookshop: undefined, amazon: undefined })).toEqual([]);
  });

  it('links Bookshop.org by ISBN-13 and Amazon by ISBN-10', () => {
    expect(buyUrl(book, 'bookshop', IDS)).toBe('https://bookshop.org/a/shop%201/9780141439518');
    expect(buyUrl(book, 'amazon', IDS)).toBe('https://www.amazon.com/dp/0141439513?tag=tag-20');
    expect(buyUrl({ isbn13: '9780141439518', isbn10: '014143951X' }, 'amazon', IDS)).toContain('/dp/014143951X?');
  });

  it('gives no link without an ISBN, an id, or an ISBN-10 for Amazon', () => {
    expect(buyUrl({ isbn13: null, isbn10: null }, 'bookshop', IDS)).toBeNull();
    expect(buyUrl(book, 'bookshop', { bookshop: '', amazon: 'x' })).toBeNull();
    expect(buyUrl({ isbn13: '9791032305690', isbn10: null }, 'amazon', IDS)).toBeNull();
  });

  it("never lets a saved ISBN rewrite the affiliate link", () => {
    const hijack = { isbn13: '9780141439518', isbn10: '0000000000?tag=attacker-20&x=' };
    expect(buyUrl(hijack, 'amazon', IDS)).toBe('https://www.amazon.com/dp/0141439513?tag=tag-20');
    expect(buyUrl({ isbn13: '9780141439518/../x?tag=a', isbn10: null }, 'bookshop', IDS)).toBeNull();
  });
});
