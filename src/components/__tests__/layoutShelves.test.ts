import { book, userBook } from '../../testing/fixtures';
import { emptyShelvesHeight, layoutShelves, MIN_SHELVES } from '../bookshelf/Bookshelf';

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => userBook({ id: `ub${i}`, books: book({ isbn13: `978000000${String(i).padStart(4, '0')}` }) }));

describe('layoutShelves', () => {
  it.each(['spines', 'covers'] as const)('shows %d empty shelves for an empty %s library', (display) => {
    const shelves = layoutShelves([], display, 400);
    expect(shelves).toHaveLength(MIN_SHELVES);
    expect(shelves.every((s) => s.books.length === 0 && s.emptyHeight > 0)).toBe(true);
    expect(new Set(shelves.map((s) => s.key)).size).toBe(MIN_SHELVES);
  });

  it.each(['spines', 'covers'] as const)('fills up to 3 shelves when a few %s fit on one', (display) => {
    const shelves = layoutShelves(many(2), display, 400);
    expect(shelves).toHaveLength(3);
    expect(shelves[0].books).toHaveLength(2);
    expect(shelves[1].books).toHaveLength(0);
  });

  it('adds more shelves when the collection needs them', () => {
    const shelves = layoutShelves(many(40), 'spines', 400);
    expect(shelves.length).toBeGreaterThan(3);
    expect(shelves.every((s) => s.books.length > 0)).toBe(true);
  });

  it('draws nothing until the width is known', () => {
    expect(layoutShelves([], 'spines', 0)).toEqual([]);
  });

  it.each(['spines', 'covers'] as const)('measures the empty %s shelves the message floats over', (display) => {
    const shelves = layoutShelves([], display, 400);
    // Each shelf is its book space plus 46px of headroom and plank.
    expect(emptyShelvesHeight(shelves)).toBeCloseTo(shelves.reduce((sum, s) => sum + s.emptyHeight + 46, 0));
  });
});
