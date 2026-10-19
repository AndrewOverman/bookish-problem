import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';

import type { UserBook } from './types';

export type LibrarySort = 'changed' | 'added' | 'title' | 'author' | 'rating' | 'finished';

export const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: 'changed', label: 'Recently changed' },
  { value: 'added', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'author', label: 'Author' },
  { value: 'rating', label: 'Rating' },
  { value: 'finished', label: 'Recently finished' },
];

/** Lowercase without accents, so "bronte" finds Brontë. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** True when every word typed appears in the book's title, subtitle, authors or tags. */
export function matchesQuery(item: UserBook, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const book = item.books;
  const haystack = fold([book.title, book.subtitle ?? '', ...book.authors, ...(item.tags ?? [])].join(' '));
  return words.every((w) => haystack.includes(w));
}

/** The title as shelved: "The Hobbit" files under H. */
export function titleKey(title: string): string {
  return fold(title).replace(/^(the|a|an)\s+/, '');
}

/** The first author's surname, then the rest of their name, so "Ursula K. Le Guin" files under L. */
export function authorKey(authors: string[]): string {
  const name = fold(authors[0] ?? '').trim();
  const parts = name.split(/\s+/);
  if (parts.length < 2) return name;
  // Keep particles like "le" or "de" with the surname.
  let i = parts.length - 1;
  while (i > 1 && /^(le|la|de|du|van|von|der|den|di|da)$/.test(parts[i - 1])) i -= 1;
  return `${parts.slice(i).join(' ')} ${parts.slice(0, i).join(' ')}`;
}

const byText = (a: string, b: string) => a.localeCompare(b);
/** Newest first, with books that have no value last. */
const newestFirst = (a: string | null | undefined, b: string | null | undefined) =>
  a && b ? b.localeCompare(a) : a ? -1 : b ? 1 : 0;

/** The books in the chosen order. 'changed' keeps the order they were loaded in (most recently changed first). */
export function sortBooks(items: UserBook[], sort: LibrarySort): UserBook[] {
  const list = [...items];
  switch (sort) {
    case 'title':
      return list.sort((a, b) => byText(titleKey(a.books.title), titleKey(b.books.title)));
    case 'author':
      return list.sort(
        (a, b) => byText(authorKey(a.books.authors), authorKey(b.books.authors)) || byText(titleKey(a.books.title), titleKey(b.books.title)),
      );
    case 'rating':
      return list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    case 'finished':
      return list.sort((a, b) => newestFirst(a.finished_at, b.finished_at));
    case 'added':
      return list.sort((a, b) => newestFirst(a.added_at, b.added_at));
    default:
      return list;
  }
}

const SORT_KEY = 'bookish.librarySort';

/** The library's search text and sort order, with the sort remembered on this device. */
export function useLibraryTools(items: UserBook[]) {
  const [query, setQuery] = useState('');
  const [sort, setSortState] = useState<LibrarySort>('changed');

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(SORT_KEY)
      .then((saved) => {
        if (live && SORT_OPTIONS.some((o) => o.value === saved)) setSortState(saved as LibrarySort);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const setSort = (next: LibrarySort) => {
    setSortState(next);
    AsyncStorage.setItem(SORT_KEY, next).catch(() => {});
  };

  const shown = useMemo(() => sortBooks(items.filter((i) => matchesQuery(i, query)), sort), [items, query, sort]);
  return { query, setQuery, sort, setSort, items: shown };
}
