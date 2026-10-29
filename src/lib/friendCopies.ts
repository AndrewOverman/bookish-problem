import { supabase } from './supabase';
import type { Book, Profile, UserBook } from './types';

/** A friend's copy of a book, with who they are. */
export type FriendCopy = { copy: UserBook; friend: Profile };

/**
 * Your friends' copies of a book, in any edition: matched on the Open Library work, or on the
 * ISBN when the work isn't known. Row Level Security only returns friends' rows, so this needs no
 * friend list. Leaves out you and, when you're looking at a friend's copy, that friend.
 */
export async function getFriendCopies(book: Book, userId: string, ownerId: string): Promise<FriendCopy[]> {
  const matches = [book.work_key && `work_key.eq.${book.work_key}`, book.isbn13 && `isbn13.eq.${book.isbn13}`].filter(
    Boolean,
  );
  if (matches.length === 0) return [];
  const { data, error } = await supabase
    .from('user_books')
    .select('*, books!inner(*), custom_status:custom_statuses(id, label)')
    .neq('user_id', userId)
    .neq('user_id', ownerId)
    .or(matches.join(','), { referencedTable: 'books' });
  if (error) throw error;
  const copies = (data ?? []) as UserBook[];
  if (copies.length === 0) return [];

  const ids = [...new Set(copies.map((c) => c.user_id))];
  const { data: people, error: peopleError } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .in('id', ids);
  if (peopleError) throw peopleError;
  const byId = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p]));

  // One row per friend: a library copy beats a wishlist one when they have both.
  const best = new Map<string, UserBook>();
  for (const copy of copies) {
    const seen = best.get(copy.user_id);
    if (!seen || (seen.shelf === 'wishlist' && copy.shelf === 'library')) best.set(copy.user_id, copy);
  }
  return [...best.values()]
    .filter((copy) => byId.has(copy.user_id))
    .map((copy) => ({ copy, friend: byId.get(copy.user_id)! }))
    // Sorted by name as read, so "@jo" sits among the J's.
    .sort((a, b) => friendName(a.friend).replace(/^@/, '').localeCompare(friendName(b.friend).replace(/^@/, '')));
}

export const friendName = (p: Profile) => p.display_name || `@${p.username}`;
