import type { Book } from '../../lib/types';

export type SpineTheme = 'classic' | 'pastel' | 'midnight' | 'botanical';

/** Book-cloth colours for spines and generated covers, each with a readable foil colour. */
const CLASSIC = [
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

/** The colour sets people can pick in Settings (Plus). Classic is everyone's default. */
export const SPINE_THEMES: Record<SpineTheme, { name: string; cloths: { cloth: string; foil: string }[] }> = {
  classic: { name: 'Classic', cloths: CLASSIC },
  pastel: {
    name: 'Pastel',
    cloths: [
      { cloth: '#E8C5C1', foil: '#5A2F2B' }, // rose
      { cloth: '#C9DCC7', foil: '#2F4A2C' }, // mint
      { cloth: '#C5D3E6', foil: '#26364F' }, // powder blue
      { cloth: '#F1E2B8', foil: '#4E3B12' }, // butter
      { cloth: '#D9CBE3', foil: '#3E2B4C' }, // lilac
      { cloth: '#F3D2B8', foil: '#5B341A' }, // peach
      { cloth: '#CFE3E0', foil: '#24453F' }, // sea glass
      { cloth: '#E7DCCB', foil: '#43372A' }, // oat
    ],
  },
  midnight: {
    name: 'Midnight',
    cloths: [
      { cloth: '#14213D', foil: '#E5C07B' }, // ink blue
      { cloth: '#1B1B1E', foil: '#D4AF6A' }, // black
      { cloth: '#2B1D3A', foil: '#E2C48F' }, // aubergine
      { cloth: '#0F3B3A', foil: '#E8D29A' }, // deep teal
      { cloth: '#3B1320', foil: '#E9C98F' }, // claret
      { cloth: '#26303B', foil: '#D9C08A' }, // slate night
      { cloth: '#1F2A1E', foil: '#DCC487' }, // forest night
    ],
  },
  botanical: {
    name: 'Botanical',
    cloths: [
      { cloth: '#556B2F', foil: '#F2E8CF' }, // olive
      { cloth: '#8A9A5B', foil: '#24301A' }, // moss
      { cloth: '#2E5E4E', foil: '#EFE6CF' }, // fern
      { cloth: '#A0522D', foil: '#FBEBDD' }, // sienna
      { cloth: '#C2A878', foil: '#2E2416' }, // wheat
      { cloth: '#6B4F3A', foil: '#F1E3CC' }, // bark
      { cloth: '#9C6B7A', foil: '#FAEDEF' }, // heather
      { cloth: '#3F4F3A', foil: '#E7DDBF' }, // ivy
    ],
  },
};

export const isSpineTheme = (v: unknown): v is SpineTheme => typeof v === 'string' && v in SPINE_THEMES;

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
export function bookLook(book: Book, theme: SpineTheme = 'classic'): BookLook {
  const h = hash(book.isbn13 ?? book.id ?? book.title);
  const cloths = SPINE_THEMES[theme].cloths;
  const { cloth, foil } = cloths[h % cloths.length];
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
