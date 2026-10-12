import type { Book } from '../../lib/types';

/** Book-cloth colours for spines and generated covers, each with a readable foil colour. */
const CLOTHS = [
  { cloth: '#7A2E2E', foil: '#F4E3C3' }, // oxblood
  { cloth: '#2F4A3A', foil: '#E8DDBF' }, // forest
  { cloth: '#1F3A5F', foil: '#E9DFC4' }, // navy
  { cloth: '#C9A66B', foil: '#2B2118' }, // mustard
  { cloth: '#5B3A5E', foil: '#EEDFCB' }, // plum
  { cloth: '#D8CBB3', foil: '#3A2E22' }, // linen
  { cloth: '#8C4A2F', foil: '#F7E8D5' }, // rust
  { cloth: '#33363B', foil: '#E6D3A3' }, // charcoal
  { cloth: '#4F6D7A', foil: '#F1E9DA' }, // slate
  { cloth: '#A4513B', foil: '#FBEBDD' }, // terracotta
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type BookLook = {
  cloth: string;
  foil: string;
  /** Spine width in points, from the page count when we know it. */
  thickness: number;
  /** Spine height in points, so a shelf isn't perfectly even. */
  height: number;
};

/** A stable look for a book: the same edition always gets the same colour and size. */
export function bookLook(book: Book): BookLook {
  const h = hash(book.isbn13 ?? book.id ?? book.title);
  const { cloth, foil } = CLOTHS[h % CLOTHS.length];
  const thickness = book.page_count
    ? Math.min(60, Math.max(28, 20 + book.page_count / 12))
    : 30 + ((h >>> 4) % 14);
  const height = 148 + ((h >>> 8) % 5) * 8;
  return { cloth, foil, thickness: Math.round(thickness), height };
}

/** "Ursula K. Le Guin" -> "Le Guin"-ish: the last word of the first author, as printed on spines. */
export function spineAuthor(book: Book): string {
  const first = book.authors[0];
  if (!first) return '';
  const words = first.trim().split(/\s+/);
  return words[words.length - 1];
}

export const SHELF_COVER_RATIO = 1.5;
