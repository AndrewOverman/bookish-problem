import { router } from 'expo-router';

import type { ShelfDisplay, UserBook } from './types';

// The book screen animates out of the tapped book, so it needs the book on its very
// first frame. Remember what the shelf already loaded instead of waiting on the network.
const recent = new Map<string, UserBook>();

export function peekUserBook(id: string): UserBook | undefined {
  return recent.get(id);
}

export type Rect = { x: number; y: number; width: number; height: number };

/** On wide screens the book opens into a two-page spread this big, instead of filling the window. */
const SPREAD_MAX_W = 1080;
const SPREAD_MAX_H = 760;
const SPREAD_MARGIN = 40;

/** Where the open book ends up: the whole window on phones, a centred spread on wide screens. */
export function openedRect(W: number, H: number, wide: boolean): Rect {
  if (!wide) return { x: 0, y: 0, width: W, height: H };
  const width = Math.min(W - SPREAD_MARGIN * 2, SPREAD_MAX_W);
  const height = Math.min(H - SPREAD_MARGIN * 2, SPREAD_MAX_H);
  return { x: (W - width) / 2, y: (H - height) / 2, width, height };
}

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
