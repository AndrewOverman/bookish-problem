import { spineFitsAuthor } from '../bookshelf/BookFaces';

describe('spineFitsAuthor', () => {
  it('keeps the author when the title leaves room', () => {
    expect(spineFitsAuthor('The Hobbit', 'Tolkien', 13, 11, 120)).toBe(true);
  });

  it('drops the author rather than squeezing it when a one-word title fills the spine', () => {
    expect(spineFitsAuthor('Neuromancer', 'Gibson', 13, 11, 100)).toBe(false);
  });

  it('drops the author beside a long title', () => {
    expect(spineFitsAuthor('A Very Long Title That Goes On And On', 'Name', 13, 11, 120)).toBe(false);
  });
});
