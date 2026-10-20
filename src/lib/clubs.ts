import { getEditions } from './bookApi';
import { addToShelf, getCopiesOfWorks } from './collection';
import { groupEditions } from './edition';
import { catalogCoverUrl } from './imageUrls';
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
  /** Changes whenever the book does; discussion, check-ins and ratings belong to one round. */
  book_round: string | null;
  /** When and where the club meets, both optional. */
  meeting_at: string | null;
  meeting_place: string | null;
  created_at: string;
};

export type MemberStatus = 'invited' | 'joined';

/** One of the signed-in user's clubs, or an invitation to one. */
export type MyClub = { status: MemberStatus; club: Club & { owner: Profile } };

export type ClubMember = {
  user_id: string;
  status: MemberStatus;
  /** Whether the club's books go on this member's library as Want to read. */
  auto_add: boolean;
  /** The last round that was done for. */
  added_round: string | null;
  profile: Profile;
};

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
  'id, owner_id, name, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends, book_round, meeting_at, meeting_place, created_at';

export function bookFromWork(work: Work): ClubBook {
  return { work_key: work.key, title: work.title, authors: work.authors, cover_url: catalogCoverUrl(work.coverUrl) };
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
    .select('user_id, status, auto_add, added_round, profile:profiles(*)')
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

/** Sets when and where the club meets; null clears it. */
export async function setMeeting(id: string, meetingAt: Date | null, place: string | null): Promise<void> {
  const { error } = await supabase
    .from('book_clubs')
    .update({ meeting_at: meetingAt?.toISOString() ?? null, meeting_place: place?.trim() || null })
    .eq('id', id);
  if (error) throw error;
}

/** Turns adding the club's books to the member's own library on or off. */
export async function setAutoAdd(clubId: string, userId: string, on: boolean): Promise<void> {
  const { error } = await supabase.from('book_club_members').update({ auto_add: on }).eq('club_id', clubId).eq('user_id', userId);
  if (error) throw error;
}

/**
 * Puts the club's current book on the member's library as Want to read, once per book.
 * Picks the oldest standard edition from Open Library. Skipped when the member already has
 * any edition of it (on either shelf), or has turned this off. Returns whether it added one.
 */
export async function addClubBookToLibrary(club: Club, member: ClubMember): Promise<boolean> {
  const round = club.book_round;
  if (!round || !club.book_work_key || member.status !== 'joined' || !member.auto_add || member.added_round === round) {
    return false;
  }
  const markDone = async () => {
    const { error } = await supabase
      .from('book_club_members')
      .update({ added_round: round })
      .eq('club_id', club.id)
      .eq('user_id', member.user_id);
    if (error) throw error;
  };
  const owned = await getCopiesOfWorks(member.user_id, [club.book_work_key]);
  if (owned.length) {
    await markDone();
    return false;
  }
  const { standard, special } = groupEditions(await getEditions(club.book_work_key, club.book_authors));
  const edition = standard[0] ?? special[0];
  // Nothing with complete details yet: try again next time rather than marking it done.
  if (!edition) return false;
  await addToShelf(member.user_id, edition, 'library');
  await markDone();
  return true;
}

// ---------------------------------------------------------------------------
// Discussion, check-ins and ratings
// ---------------------------------------------------------------------------

export const MAX_POST_LENGTH = 2000;
export const MAX_MEETING_PLACE = 120;

export type Post = { id: string; user_id: string; body: string; created_at: string; profile: Profile };
export type Progress = { user_id: string; percent: number; updated_at: string };
export type Rating = { book_round: string; user_id: string; rating: number };
export type PastBook = {
  book_round: string;
  book_work_key: string | null;
  book_title: string;
  book_authors: string[];
  book_cover_url: string | null;
  reading_starts: string | null;
  reading_ends: string | null;
};

/** The discussion about one book, oldest first. */
export async function listPosts(clubId: string, round: string): Promise<Post[]> {
  const { data, error } = await supabase
    .from('book_club_posts')
    .select('id, user_id, body, created_at, profile:profiles(*)')
    .eq('club_id', clubId)
    .eq('book_round', round)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as Post[];
}

export async function addPost(clubId: string, round: string, body: string): Promise<void> {
  const { error } = await supabase.from('book_club_posts').insert({ club_id: clubId, book_round: round, body: body.trim() });
  if (error) throw error;
}

export async function deletePost(id: string): Promise<void> {
  const { error } = await supabase.from('book_club_posts').delete().eq('id', id);
  if (error) throw error;
}

/** Everyone's latest check-in on one book. */
export async function listProgress(clubId: string, round: string): Promise<Progress[]> {
  const { data, error } = await supabase
    .from('book_club_progress')
    .select('user_id, percent, updated_at')
    .eq('club_id', clubId)
    .eq('book_round', round);
  if (error) throw error;
  return (data ?? []) as Progress[];
}

/** Checks in on the current book (0 to 100%), replacing the member's earlier check-in. */
export async function setProgress(clubId: string, percent: number): Promise<void> {
  const { error } = await supabase.rpc('set_club_progress', { club: clubId, percent: Math.round(percent) });
  if (error) throw error;
}

/** Every rating in the club, for the current book and the ones before it. */
export async function listRatings(clubId: string): Promise<Rating[]> {
  const { data, error } = await supabase.from('book_club_ratings').select('book_round, user_id, rating').eq('club_id', clubId);
  if (error) throw error;
  return (data ?? []) as Rating[];
}

/** Rates the current book (1 to 5 stars) once its reading window is over. */
export async function rateClubBook(clubId: string, rating: number): Promise<void> {
  const { error } = await supabase.rpc('rate_club_book', { club: clubId, rating });
  if (error) throw error;
}

/** The books the club read before its current one, most recent first. */
export async function listPastBooks(clubId: string): Promise<PastBook[]> {
  const { data, error } = await supabase
    .from('book_club_past_books')
    .select('book_round, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends')
    .eq('club_id', clubId)
    .order('reading_ends', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PastBook[];
}

/** The average of a round's ratings to one decimal, and how many there are. */
export function averageRating(ratings: Rating[], round: string | null): { average: number; count: number } | null {
  const mine = ratings.filter((r) => r.book_round === round);
  if (!mine.length) return null;
  const average = Math.round((mine.reduce((sum, r) => sum + r.rating, 0) / mine.length) * 10) / 10;
  return { average, count: mine.length };
}

/** Whether the club's reading window has ended (its last day counts), so the book can be rated. */
export function isReadingOver(club: Pick<Club, 'reading_ends'>, today = new Date()): boolean {
  return !!club.reading_ends && club.reading_ends <= isoDate(today);
}

/** "Sat, Nov 21 at 7:00 PM". */
export function meetingLabel(meetingAt: string, now = new Date()): string {
  const d = new Date(meetingAt);
  return `${shortDate(d, now)} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/** Combines a YYYY-MM-DD date and an H:MM (24-hour, or with am/pm) time, or null if either isn't valid. */
export function parseMeeting(date: string, time: string): Date | null {
  const day = parseIsoDate(date);
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(time.trim());
  if (!day || !m) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const half = m[3]?.toLowerCase();
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (half === 'pm' ? 12 : 0);
  }
  if (hours > 23 || minutes > 59) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
}

// ---------------------------------------------------------------------------
// Alerts: invitations, and open polls closing soon that the user hasn't voted in
// ---------------------------------------------------------------------------

/** How soon before closing an unvoted poll shows as an alert. */
export const POLL_ALERT_HOURS = 48;

export type ClubAlert =
  | { kind: 'invite'; clubId: string; clubName: string; from: Profile }
  | { kind: 'poll'; clubId: string; clubName: string; pollId: string; question: string; closesAt: string };

export async function getClubAlerts(userId: string, now = new Date()): Promise<ClubAlert[]> {
  const mine = await listMyClubs(userId);
  const alerts: ClubAlert[] = mine
    .filter((m) => m.status === 'invited')
    .map((m) => ({ kind: 'invite', clubId: m.club.id, clubName: m.club.name, from: m.club.owner }));
  const joined = mine.filter((m) => m.status === 'joined');
  if (!joined.length) return alerts;
  const soon = new Date(now.getTime() + POLL_ALERT_HOURS * 3_600_000);
  const { data, error } = await supabase
    .from('book_club_polls')
    .select('id, club_id, question, closes_at, votes:book_club_votes!book_club_votes_poll_id_fkey(user_id)')
    .in(
      'club_id',
      joined.map((m) => m.club.id),
    )
    .gt('closes_at', now.toISOString())
    .lte('closes_at', soon.toISOString())
    .order('closes_at', { ascending: true });
  if (error) throw error;
  const names = new Map(joined.map((m) => [m.club.id, m.club.name]));
  type Row = { id: string; club_id: string; question: string; closes_at: string; votes: { user_id: string }[] | null };
  for (const p of (data ?? []) as Row[]) {
    if ((p.votes ?? []).some((v) => v.user_id === userId)) continue;
    alerts.push({
      kind: 'poll',
      clubId: p.club_id,
      clubName: names.get(p.club_id) ?? '',
      pollId: p.id,
      question: p.question,
      closesAt: p.closes_at,
    });
  }
  return alerts;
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
