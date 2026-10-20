import { displayCoverUrl } from './imageUrls';
import { supabase } from './supabase';

/** A friend started or finished a book, as the database recorded it (migration 0008). */
export type FriendActivity = {
  id: string;
  kind: 'started' | 'finished';
  happened_at: string;
  user_book_id: string;
  friend_id: string;
  friend_username: string;
  friend_display_name: string | null;
  friend_avatar_url: string | null;
  book_title: string;
  book_cover_url: string | null;
};

/** One card of the friend activity banner. */
export type ActivityCard =
  | {
      type: 'event';
      id: string;
      friendName: string;
      kind: 'started' | 'finished';
      bookTitle: string;
      coverUrl: string | null;
      userBookId: string;
    }
  | { type: 'more'; id: 'more'; count: number };

/** How many friends' events the banner shows before folding the rest into "and N more". */
export const MAX_CARDS = 3;

/**
 * Friends' news since the user last looked, newest first, and marks it seen so it
 * shows once across all their devices. Empty when there's nothing new, on the very
 * first look, or before migration 0008 has run.
 */
export async function takeFriendActivity(): Promise<FriendActivity[]> {
  const { data, error } = await supabase.rpc('take_friend_activity');
  if (error) return [];
  return (data ?? []) as FriendActivity[];
}

/**
 * Turns news into banner cards: newest first, a book a friend both started and finished
 * shown once as finished, and anything past `max` folded into an "and N more" card.
 */
export function toActivityCards(events: FriendActivity[], max = MAX_CARDS): ActivityCard[] {
  const sorted = [...events].sort((a, b) => b.happened_at.localeCompare(a.happened_at));
  const finished = new Set(sorted.filter((e) => e.kind === 'finished').map((e) => e.user_book_id));
  const shown = sorted.filter((e) => e.kind === 'finished' || !finished.has(e.user_book_id));

  const cards: ActivityCard[] = shown.slice(0, max).map((e) => ({
    type: 'event',
    id: e.id,
    friendName: e.friend_display_name?.trim() || e.friend_username,
    kind: e.kind,
    bookTitle: e.book_title,
    coverUrl: displayCoverUrl(e.book_cover_url) ?? null,
    userBookId: e.user_book_id,
  }));
  const rest = shown.length - cards.length;
  if (rest > 0) cards.push({ type: 'more', id: 'more', count: rest });
  return cards;
}

/** What a card says, also read out by screen readers. */
export function describeCard(card: ActivityCard): string {
  if (card.type === 'more') {
    return `and ${card.count} more from your friends`;
  }
  return `${card.friendName} ${card.kind} ${card.bookTitle}`;
}

/** Whether friends see when the user starts or finishes a book. On unless they turned it off. */
export async function getActivitySharing(userId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('activity_settings').select('share').eq('user_id', userId).maybeSingle();
  // Null when the setting can't be read (offline, or the database update isn't applied yet), so the
  // switch isn't shown as on when it may not be.
  if (error) return null;
  return data?.share !== false;
}

/** Turning sharing off also takes back news friends haven't seen yet. */
export async function setActivitySharing(userId: string, share: boolean): Promise<void> {
  const { error } = await supabase
    .from('activity_settings')
    .upsert({ user_id: userId, share }, { onConflict: 'user_id' });
  if (error) throw error;
}
