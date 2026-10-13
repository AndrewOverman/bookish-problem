import { useEffect, useState } from 'react';

import { getBookSeries } from './bookApi';
import type { SeriesInfo } from './series';
import type { Book } from './types';

/** Series looked up this session, by book, so reopening a book shows its series straight away. */
const cache = new Map<string, SeriesInfo | null>();

const cacheKey = (book: Pick<Book, 'work_key' | 'open_library_key'>) => `${book.work_key ?? ''}|${book.open_library_key ?? ''}`;

/**
 * The series a book belongs to, from Open Library. Undefined while loading, null when the book
 * isn't in a series (or Open Library can't be reached: the series line is a nicety).
 */
export function useBookSeries(book: Pick<Book, 'work_key' | 'open_library_key'>): SeriesInfo | null | undefined {
  const key = cacheKey(book);
  const { work_key, open_library_key } = book;
  // Bumped when a lookup lands in the cache, to re-render with it.
  const [, setLoaded] = useState(0);

  useEffect(() => {
    if (cache.has(key) || (!work_key && !open_library_key)) return;
    const controller = new AbortController();
    getBookSeries({ work_key, open_library_key }, controller.signal)
      .catch(() => null)
      .then((found) => {
        if (controller.signal.aborted) return;
        cache.set(key, found);
        setLoaded((n) => n + 1);
      });
    return () => controller.abort();
  }, [key, work_key, open_library_key]);

  if (!work_key && !open_library_key) return null;
  return cache.has(key) ? cache.get(key) : undefined;
}
