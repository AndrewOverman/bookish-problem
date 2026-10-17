import { supabase } from './supabase';
import type { Profile, Work } from './types';

/**
 * Book clubs (migration 0011): a group of friends reading one book between two dates, with
 * polls of 2 to 5 books to pick the next one. Whoever creates a club owns it: only they invite
 * friends, set the book and start polls. The database enforces all of that; these helpers
 * only shape the calls.
 */

/** A book as a club stores it: a work from search rather than a particular edition. */
export type ClubBook = {
  work_key: string | null;
  title: string;
  authors: string[];
  cover_url: string | null;
};

export type Club = {
  id: string;
  owner_id: string;
  name: string;
  book_work_key: string | null;
  book_title: string | null;
  book_authors: string[];
  book_cover_url: string | null;
  /** YYYY-MM-DD, set together with the book. */
  reading_starts: string | null;
  reading_ends: string | null;
  created_at: string;
};

export type MemberStatus = 'invited' | 'joined';

/** One of the signed-in user's clubs, or an invitation to one. */
export type MyClub = { status: MemberStatus; club: Club & { owner: Profile } };

export type ClubMember = { user_id: string; status: MemberStatus; profile: Profile };

export type PollOption = ClubBook & { id: string; position: number };
export type Vote = { user_id: string; option_id: string };
export type Poll = {
  id: string;
  club_id: string;
  question: string;
  closes_at: string;
  created_at: string;
  options: PollOption[];
  votes: Vote[];
};

export const MAX_CLUB_NAME = 60;
export const MAX_POLL_QUESTION = 120;
export const MAX_POLL_BOOKS = 5;
export const MIN_POLL_BOOKS = 2;
export const DEFAULT_POLL_QUESTION = 'What should we read next?';

const CLUB_COLUMNS =
  'id, owner_id, name, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends, created_at';

export function bookFromWork(work: Work): ClubBook {
  return { work_key: work.key, title: work.title, authors: work.authors, cover_url: work.coverUrl };
}

/** The club's current book, or null before the owner picks one. */
export function clubBook(club: Club): ClubBook | null {
  return club.book_title
    ? { work_key: club.book_work_key, title: club.book_title, authors: club.book_authors ?? [], cover_url: club.book_cover_url }
    : null;
}

// ---------------------------------------------------------------------------
// Clubs and members
// ---------------------------------------------------------------------------

/** Clubs the user is in, and ones they've been invited to, newest first. */
export async function listMyClubs(userId: string): Promise<MyClub[]> {
  const { data, error } = await supabase
    .from('book_club_members')
    .select(`status, club:book_clubs(${CLUB_COLUMNS}, owner:profiles!book_clubs_owner_id_fkey(*))`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as MyClub[]).filter((row) => row.club);
}

export async function createClub(name: string): Promise<Club> {
  const { data, error } = await supabase.from('book_clubs').insert({ name: name.trim() }).select(CLUB_COLUMNS).single();
  if (error) throw error;
  return data as Club;
}

export async function getClub(id: string): Promise<Club | null> {
  const { data, error } = await supabase.from('book_clubs').select(CLUB_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Club | null) ?? null;
}

/** Sets the book the club is reading and the dates it's read between. */
export async function setClubBook(id: string, book: ClubBook, starts: string, ends: string): Promise<void> {
  const { error } = await supabase
    .from('book_clubs')
    .update({
      book_work_key: book.work_key,
      book_title: book.title,
      book_authors: book.authors,
      book_cover_url: book.cover_url,
      reading_starts: starts,
      reading_ends: ends,
    })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteClub(id: string): Promise<void> {
  const { error } = await supabase.from('book_clubs').delete().eq('id', id);
  if (error) throw error;
}

/** Everyone in the club and everyone invited, owner first, then in the order they were added. */
export async function listMembers(clubId: string): Promise<ClubMember[]> {
  const { data, error } = await supabase
    .from('book_club_members')
    .select('user_id, status, profile:profiles(*)')
    .eq('club_id', clubId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as ClubMember[];
}

export async function inviteToClub(clubId: string, userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  const { error } = await supabase.from('book_club_members').insert(userIds.map((user_id) => ({ club_id: clubId, user_id })));
  if (error) throw error;
}

export async function joinClub(clubId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('book_club_members').update({ status: 'joined' }).eq('club_id', clubId).eq('user_id', userId);
  if (error) throw error;
}

/** Declining an invitation, leaving a club, or (for the owner) removing someone. */
export async function removeFromClub(clubId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('book_club_members').delete().eq('club_id', clubId).eq('user_id', userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------

/** The club's polls, newest first, with their books in order and every vote. */
export async function listPolls(clubId: string): Promise<Poll[]> {
  const { data, error } = await supabase
    .from('book_club_polls')
    .select(
      // Named relationships, since votes also link polls to options.
      'id, club_id, question, closes_at, created_at, ' +
        'options:book_club_poll_options!book_club_poll_options_poll_id_fkey(id, position, work_key, title, authors, cover_url), ' +
        'votes:book_club_votes!book_club_votes_poll_id_fkey(user_id, option_id)',
    )
    .eq('club_id', clubId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Poll[]).map((p) => ({
    ...p,
    options: [...(p.options ?? [])].sort((a, b) => a.position - b.position),
    votes: p.votes ?? [],
  }));
}

export async function createPoll(clubId: string, question: string, closesAt: Date, books: ClubBook[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_club_poll', {
    club: clubId,
    question: question.trim(),
    closes_at: closesAt.toISOString(),
    books,
  });
  if (error) throw error;
  return data as string;
}

/** Votes for a book, replacing any earlier vote in the same poll. */
export async function castVote(pollId: string, optionId: string): Promise<void> {
  const { error } = await supabase.rpc('cast_club_vote', { poll: pollId, option: optionId });
  if (error) throw error;
}

/** The owner closes a poll before its closing time. */
export async function endPoll(pollId: string, now = new Date()): Promise<void> {
  const { error } = await supabase.from('book_club_polls').update({ closes_at: now.toISOString() }).eq('id', pollId);
  if (error) throw error;
}

export async function deletePoll(pollId: string): Promise<void> {
  const { error } = await supabase.from('book_club_polls').delete().eq('id', pollId);
  if (error) throw error;
}

export function isPollOpen(poll: Pick<Poll, 'closes_at'>, now = new Date()): boolean {
  return new Date(poll.closes_at).getTime() > now.getTime();
}

export type Tally = {
  /** Votes per option id (every option present, zero included). */
  counts: Record<string, number>;
  total: number;
  /** The options with the most votes; empty when nobody has voted, several on a tie. */
  leaders: string[];
};

export function tallyPoll(poll: Pick<Poll, 'options' | 'votes'>): Tally {
  const counts: Record<string, number> = Object.fromEntries(poll.options.map((o) => [o.id, 0]));
  for (const v of poll.votes) if (v.option_id in counts) counts[v.option_id] += 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...Object.values(counts));
  const leaders = top > 0 ? poll.options.filter((o) => counts[o.id] === top).map((o) => o.id) : [];
  return { counts, total, leaders };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** A local calendar date as YYYY-MM-DD. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Parses YYYY-MM-DD as a local date, or null when it isn't a real date. */
export function parseIsoDate(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Polls close at the end of the chosen day, so "closes Friday" means all of Friday. */
export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
}

/** Whole days from one local date to another. */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

/** "Fri, Oct 24", with the year only when it isn't this year. */
export function shortDate(d: Date, today = new Date()): string {
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Where the club is in its reading window, e.g. "12 days left". */
export function readingProgress(
  club: Pick<Club, 'reading_starts' | 'reading_ends'>,
  today = new Date(),
): { label: string; fraction: number } | null {
  const starts = club.reading_starts ? parseIsoDate(club.reading_starts) : null;
  const ends = club.reading_ends ? parseIsoDate(club.reading_ends) : null;
  if (!starts || !ends) return null;
  const length = daysBetween(starts, ends) + 1;
  const done = daysBetween(starts, today);
  if (done < 0) {
    const wait = -done;
    return { label: wait === 1 ? 'Starts tomorrow' : `Starts in ${wait} days`, fraction: 0 };
  }
  const left = daysBetween(today, ends);
  if (left < 0) return { label: `Ended ${shortDate(ends, today)}`, fraction: 1 };
  return {
    label: left === 0 ? 'Last day' : left === 1 ? '1 day left' : `${left} days left`,
    fraction: Math.min(1, (done + 1) / length),
  };
}

/** When a poll closes or closed, e.g. "Closes Fri, Oct 24" or "Closed Oct 20". */
export function pollClosingLabel(poll: Pick<Poll, 'closes_at'>, now = new Date()): string {
  const closes = new Date(poll.closes_at);
  if (!isPollOpen(poll, now)) return `Closed ${shortDate(closes, now)}`;
  const days = daysBetween(now, closes);
  if (days === 0) return 'Closes today';
  if (days === 1) return 'Closes tomorrow';
  return `Closes ${shortDate(closes, now)}`;
}
