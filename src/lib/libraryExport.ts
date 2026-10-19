import { Platform, Share } from 'react-native';

import { getShelf } from './collection';
import { toCsv } from './csv';
import { READING_STATUS_LABELS, type UserBook } from './types';

/** The columns of an export, which import also reads back. */
export const EXPORT_HEADERS = [
  'Title',
  'Subtitle',
  'Authors',
  'ISBN-13',
  'ISBN-10',
  'Publisher',
  'Published',
  'Format',
  'Pages',
  'Edition',
  'Shelf',
  'Status',
  'Rating',
  'Started',
  'Finished',
  'Tags',
  'Notes',
  'Added',
] as const;

/** One row per copy: library first, then wishlist. Lists inside a cell are separated by "; ". */
export function libraryCsv(copies: UserBook[]): string {
  const rows = copies.map((c) => [
    c.books.title,
    c.books.subtitle,
    c.books.authors.join('; '),
    c.books.isbn13,
    c.books.isbn10,
    c.books.publisher,
    c.books.published_date,
    c.books.format,
    c.books.page_count,
    c.books.edition_name,
    c.shelf === 'library' ? 'Library' : 'Wishlist',
    c.custom_status?.label ?? READING_STATUS_LABELS[c.reading_status],
    c.rating,
    c.started_at,
    c.finished_at,
    (c.tags ?? []).join('; '),
    c.notes,
    c.added_at?.slice(0, 10),
  ]);
  return toCsv([[...EXPORT_HEADERS], ...rows]);
}

/** "bookish-problem-library-2026-10-19.csv" */
export const exportFileName = (today = new Date()) => `bookish-problem-library-${today.toISOString().slice(0, 10)}.csv`;

/** Every copy on both shelves as CSV. */
export async function exportLibrary(userId: string): Promise<string> {
  const [library, wishlist] = await Promise.all([getShelf(userId, 'library'), getShelf(userId, 'wishlist')]);
  return libraryCsv([...library, ...wishlist]);
}

/**
 * Hands a text file to the person: a download in the browser, the share sheet on phones
 * (where they can save it to Files or send it to themselves).
 */
export async function saveTextFile(fileName: string, text: string, mimeType = 'text/csv'): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: fileName, message: text });
}
