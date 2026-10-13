import { useEffect, useState } from 'react';

import { getBookSeries } from './bookApi';
import type { SeriesInfo } from './series';
import type { Book } from './types';

/** Series looked up this session, by book, so reopening a book shows its series straight away. */
const cache = new Map<string, SeriesInfo | null>();

/**
 * The series Open Library links a book to. Undefined while loading, null when it isn't linked
 * to one (or Open Library can't be reached: the series link is a nicety).
 */
export function useBookSeries(book: Pick<Book, 'work_key'>): SeriesInfo | null | undefined {
  const key = book.work_key;
  // Bumped when a lookup lands in the cache, to re-render with it.
  const [, setLoaded] = useState(0);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    const controller = new AbortController();
    getBookSeries({ work_key: key }, controller.signal)
      .catch(() => null)
      .then((found) => {
        if (controller.signal.aborted) return;
        cache.set(key, found);
        setLoaded((n) => n + 1);
      });
    return () => controller.abort();
  }, [key]);

  if (!key) return null;
  return cache.has(key) ? cache.get(key) : undefined;
}
