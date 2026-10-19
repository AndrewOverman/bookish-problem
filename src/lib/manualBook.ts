import { isbn10From13, normalizeIsbn } from './bookApi';
import { addToShelf } from './collection';
import { toEdition } from './edition';
import type { Edition, Shelf } from './types';

/** Formats offered on the add-it-yourself form. */
export const MANUAL_FORMATS = ['Hardcover', 'Paperback', 'Ebook', 'Audiobook', 'Other'] as const;

export type ManualBookForm = {
  title: string;
  /** Comma-separated. */
  authors: string;
  edition: string;
  format: string;
  publisher: string;
  year: string;
  pages: string;
  isbn: string;
  shelf: Shelf;
};

export const EMPTY_MANUAL_FORM: ManualBookForm = {
  title: '',
  authors: '',
  edition: '',
  format: '',
  publisher: '',
  year: '',
  pages: '',
  isbn: '',
  shelf: 'library',
};

/** Turns the form into an edition, or says what to fix. */
export function manualEdition(form: ManualBookForm, thisYear = new Date().getFullYear()): { edition: Edition } | { error: string } {
  const title = form.title.trim();
  if (!title) return { error: 'Add the book’s title.' };

  const typedIsbn = form.isbn.replace(/[^0-9Xx]/g, '').toUpperCase();
  const isbn13 = typedIsbn ? normalizeIsbn(typedIsbn) : null;
  if (typedIsbn && !isbn13) return { error: 'That ISBN doesn’t look right. Check it, or leave it blank.' };

  const year = form.year.trim();
  if (year && !(/^\d{4}$/.test(year) && Number(year) >= 1400 && Number(year) <= thisYear + 1)) {
    return { error: 'Enter the year as four digits, like 1999.' };
  }

  const pagesText = form.pages.trim();
  const pages = pagesText ? Number(pagesText) : null;
  if (pagesText && !(Number.isInteger(pages) && pages! > 0 && pages! < 100000)) {
    return { error: 'Pages should be a whole number.' };
  }

  const edition = toEdition({
    title,
    authors: form.authors.split(',').map((a) => a.trim()).filter(Boolean),
    edition_name: form.edition,
    format: form.format,
    publisher: form.publisher,
    published_date: year,
    page_count: pages,
    isbn13,
    isbn10: typedIsbn.length === 10 ? typedIsbn : isbn13 ? isbn10From13(isbn13) : null,
    // No cover: shelves draw one from the title, as they do for any book without a picture.
    cover_url: null,
  });
  return edition ? { edition } : { error: 'Add the book’s title.' };
}

/** Saves a typed-in book to the shared catalogue and puts it on the chosen shelf. */
export async function addManualBook(userId: string, form: ManualBookForm): Promise<Edition> {
  const result = manualEdition(form);
  if ('error' in result) throw new Error(result.error);
  await addToShelf(userId, result.edition, form.shelf);
  return result.edition;
}
