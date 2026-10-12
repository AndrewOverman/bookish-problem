import { router } from 'expo-router';

import type { ShelfDisplay, UserBook } from './types';

// The book screen animates out of the tapped book, so it needs the book on its very
// first frame. Remember what the shelf already loaded instead of waiting on the network.
const recent = new Map<string, UserBook>();

export function peekUserBook(id: string): UserBook | undefined {
  return recent.get(id);
}

export type Rect = { x: number; y: number; width: number; height: number };

/** Opens a copy from a bookshelf, growing it out of `from` (window coordinates). */
export function openShelfBook(item: UserBook, from: Rect | null, display: ShelfDisplay) {
  recent.set(item.id, item);
  router.push({
    pathname: '/shelf/[id]',
    params: from
      ? {
          id: item.id,
          from: display,
          x: String(Math.round(from.x)),
          y: String(Math.round(from.y)),
          w: String(Math.round(from.width)),
          h: String(Math.round(from.height)),
        }
      : { id: item.id },
  });
}
