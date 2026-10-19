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

  it('drops a surname with wide letters that would only just not fit', () => {
    // Seen on a friend's shelf as "Muraka…".
    expect(spineFitsAuthor('Norwegian Wood', 'Murakami', 13, 11, 130)).toBe(false);
    expect(spineFitsAuthor('Norwegian Wood', 'Murakami', 13, 11, 150)).toBe(true);
  });
});
