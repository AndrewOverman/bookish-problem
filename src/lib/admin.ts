import { useEffect, useState } from 'react';

import { authRedirectUrl } from './profile';
import type { Period } from './stats';
import { MONTH_LABELS } from './stats';
import { supabase } from './supabase';
import type { ReadingStatus } from './types';

/**
 * The admin dashboard's data. Everything here goes through the admin_* database functions
 * (migration 0013) and the admin-users Edge Function, which refuse anyone who isn't in
 * app_admins, so these calls are safe to ship in the app everyone downloads.
 */

export type MonthCount = { month: string; count: number };

export type BookCount = {
  id: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  isbn13: string | null;
  owners?: number;
  wanted?: number;
};

export type AppStats = {
  users: number;
  new_users_7d: number;
  new_users_30d: number;
  active_users_7d: number;
  active_users_30d: number;
  suspended_users: number;
  unconfirmed_users: number;
  /** People with Plus right now (paid, cancelled but not run out, or on a trial). */
  plus_members: number;
  paying_subscribers: number;
  trials_running: number;
  editions: number;
  library_copies: number;
  wishlist_items: number;
  books_read: number;
  status_counts: Partial<Record<ReadingStatus, number>>;
  loans: number;
  friendships: number;
  friend_requests: number;
  clubs: number;
  club_members: number;
  club_invites: number;
  polls: number;
  votes: number;
  posts: number;
  errors_24h: number;
  errors_7d: number;
  signups_by_month: MonthCount[];
  books_added_by_month: MonthCount[];
  books_finished_by_month: MonthCount[];
  top_books: BookCount[];
  top_wished: BookCount[];
};

export type AdminUser = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  email: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  banned_until: string | null;
  is_admin: boolean;
  has_plus: boolean;
  library_count: number;
  wishlist_count: number;
  read_count: number;
  reading_count: number;
  friends_count: number;
  clubs_count: number;
  errors_7d: number;
};

export type UserDetail = {
  user: AdminUser;
  status_counts: Partial<Record<ReadingStatus, number>>;
  pages_read: number;
  average_rating: number | null;
  finished_by_year: { year: number; count: number }[];
  books_added_by_month: MonthCount[];
  loans: number;
  custom_statuses: number;
  posts: number;
  pending_requests: number;
  recent_books: {
    title: string;
    authors: string[];
    cover_url: string | null;
    shelf: 'library' | 'wishlist';
    reading_status: ReadingStatus;
    added_at: string;
  }[];
  clubs: { id: string; name: string; status: 'invited' | 'joined'; owner: boolean }[];
  friends: { id: string; username: string; display_name: string | null; avatar_url: string | null }[];
  recent_errors: Pick<AppError, 'id' | 'kind' | 'message' | 'screen' | 'platform' | 'created_at'>[];
};

export type AdminClub = {
  id: string;
  name: string;
  owner_id: string;
  owner_username: string | null;
  owner_display_name: string | null;
  book_title: string | null;
  book_authors: string[];
  book_cover_url: string | null;
  reading_starts: string | null;
  reading_ends: string | null;
  meeting_at: string | null;
  created_at: string;
  members: number;
  invited: number;
  polls: number;
  posts: number;
  books_read: number;
};

export type ClubDetail = {
  club: AdminClub;
  members: {
    user_id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
    status: 'invited' | 'joined';
    since: string;
    owner: boolean;
    progress: number | null;
    posts: number;
  }[];
  past_books: {
    title: string;
    authors: string[];
    reading_starts: string | null;
    reading_ends: string | null;
    average_rating: number | null;
  }[];
};

export type ErrorKind = 'crash' | 'uncaught' | 'shown';
export type ErrorPlatform = 'ios' | 'android' | 'web';

export type AppError = {
  id: string;
  user_id: string | null;
  kind: ErrorKind;
  message: string;
  stack: string | null;
  screen: string | null;
  platform: ErrorPlatform | null;
  app_version: string | null;
  context: Record<string, unknown> | null;
  created_at: string;
  user: { id: string; username: string; display_name: string | null } | null;
};

export type ErrorGroup = { message: string; kind: ErrorKind; occurrences: number; people: number; last_seen: string };

// ---------------------------------------------------------------------------
// Who's an admin
// ---------------------------------------------------------------------------

const adminCache = new Map<string, boolean>();

/** For tests: forget who's an admin. */
export function resetAdminCache() {
  adminCache.clear();
}

/** Whether someone is an admin. False when signed out, or before migration 0013 has run. */
export async function checkIsAdmin(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  const known = adminCache.get(userId);
  if (known !== undefined) return known;
  try {
    const { data, error } = await supabase.rpc('is_admin');
    // A failed check (say, before migration 0013 has run) isn't remembered, so it's asked again next time.
    if (error) return false;
    const admin = data === true;
    adminCache.set(userId, admin);
    return admin;
  } catch {
    // Offline: not an admin for now, and ask again next time.
    return false;
  }
}

/** Whether the signed-in user is an admin: null while checking. */
export function useIsAdmin(userId: string | undefined): boolean | null {
  const [admin, setAdmin] = useState<boolean | null>(() => (userId ? (adminCache.get(userId) ?? null) : false));
  useEffect(() => {
    let cancelled = false;
    checkIsAdmin(userId).then((a) => !cancelled && setAdmin(a));
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return admin;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const getAppStats = () => call<AppStats>('admin_app_stats');
export const listUsers = async () => (await call<AdminUser[] | null>('admin_list_users')) ?? [];
export const getUserDetail = (userId: string) => call<UserDetail>('admin_user_detail', { target: userId });
export const listClubs = async () => (await call<AdminClub[] | null>('admin_list_clubs')) ?? [];
export const getClubDetail = (clubId: string) => call<ClubDetail>('admin_club_detail', { club: clubId });
export const getErrorGroups = async (since: string) =>
  (await call<ErrorGroup[] | null>('admin_error_groups', { since })) ?? [];

/** The last 12 months as chart bars, labelled Jan, Feb, ... ("measure" holds the count). */
export function monthlyPeriods(months: MonthCount[] | null | undefined): Period[] {
  return (months ?? []).map((m) => ({
    label: MONTH_LABELS[Number(m.month.slice(5, 7)) - 1] ?? m.month,
    books: m.count,
    pages: 0,
  }));
}

/** "2026-03" → "March 2026", for a tapped bar. */
export function describeMonth(months: MonthCount[] | null | undefined) {
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return (label: string) => {
    const match = (months ?? []).find((m) => MONTH_LABELS[Number(m.month.slice(5, 7)) - 1] === label);
    return match ? `${names[Number(match.month.slice(5, 7)) - 1]} ${match.month.slice(0, 4)}` : label;
  };
}

export const isSuspended = (u: Pick<AdminUser, 'banned_until'>, now = new Date()) =>
  Boolean(u.banned_until && new Date(u.banned_until) > now);

/** The name to show for an account: display name, else @username, else the email. */
export const adminUserName = (u: Pick<AdminUser, 'display_name' | 'username' | 'email'>) =>
  u.display_name?.trim() || (u.username ? `@${u.username}` : (u.email ?? 'Unknown user'));

export type UserSort = 'newest' | 'last_seen' | 'library' | 'read' | 'name';
export type UserFilter = 'all' | 'active' | 'suspended' | 'unconfirmed' | 'admins';

/** The users table after the search box, filter and sort. Search matches name, username or email. */
export function filterUsers(users: AdminUser[], query: string, filter: UserFilter, sort: UserSort, now = new Date()) {
  const q = query.trim().toLowerCase();
  const monthAgo = now.getTime() - 30 * 86_400_000;
  const shown = users.filter((u) => {
    if (q && ![u.username, u.display_name, u.email].some((v) => v?.toLowerCase().includes(q))) return false;
    if (filter === 'active') return Boolean(u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() > monthAgo);
    if (filter === 'suspended') return isSuspended(u, now);
    if (filter === 'unconfirmed') return !u.email_confirmed_at;
    if (filter === 'admins') return u.is_admin;
    return true;
  });
  const time = (s: string | null) => (s ? new Date(s).getTime() : 0);
  const compare: Record<UserSort, (a: AdminUser, b: AdminUser) => number> = {
    newest: (a, b) => time(b.created_at) - time(a.created_at),
    last_seen: (a, b) => time(b.last_sign_in_at) - time(a.last_sign_in_at),
    library: (a, b) => b.library_count - a.library_count,
    read: (a, b) => b.read_count - a.read_count,
    name: (a, b) => adminUserName(a).replace(/^@/, '').localeCompare(adminUserName(b).replace(/^@/, '')),
  };
  return [...shown].sort(compare[sort]);
}

// ---------------------------------------------------------------------------
// The error log
// ---------------------------------------------------------------------------

export type ErrorRange = '24h' | '7d' | '30d' | 'all';
export type ErrorFilter = {
  search?: string;
  kinds?: ErrorKind[];
  platform?: ErrorPlatform | null;
  userId?: string | null;
  range?: ErrorRange;
  /** Only errors older than this, to load the next page. */
  before?: string | null;
};

export const ERROR_PAGE = 50;

/** When a range starts, or null for all time. */
export function rangeStart(range: ErrorRange, now = new Date()): string | null {
  const hours = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30, all: 0 }[range];
  return hours ? new Date(now.getTime() - hours * 3_600_000).toISOString() : null;
}

/** PostgREST's or() splits on commas and parentheses, so leave those out of a search. */
const searchable = (text: string) => text.replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim();

/** Errors matching a filter, newest first, a page at a time. */
export async function listErrors(filter: ErrorFilter = {}, now = new Date()): Promise<AppError[]> {
  let query = supabase
    .from('app_errors')
    .select('id, user_id, kind, message, stack, screen, platform, app_version, context, created_at, user:profiles(id, username, display_name)');
  const search = searchable(filter.search ?? '');
  if (search) query = query.or(`message.ilike.*${search}*,screen.ilike.*${search}*`);
  if (filter.kinds?.length) query = query.in('kind', filter.kinds);
  if (filter.platform) query = query.eq('platform', filter.platform);
  if (filter.userId) query = query.eq('user_id', filter.userId);
  const since = rangeStart(filter.range ?? 'all', now);
  if (since) query = query.gte('created_at', since);
  if (filter.before) query = query.lt('created_at', filter.before);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(ERROR_PAGE);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AppError[];
}

/** Clears errors from the log for good. */
export async function deleteErrors(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase.from('app_errors').delete().in('id', ids);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Changing accounts
// ---------------------------------------------------------------------------

/** Fixes someone's username or display name. Throws a readable message when the username is taken. */
export async function updateUserProfile(userId: string, username: string, displayName: string): Promise<void> {
  const { error } = await supabase.rpc('admin_update_profile', {
    target: userId,
    new_username: username,
    new_display_name: displayName,
  });
  if (!error) return;
  if (error.code === '23505') throw new Error('That username is taken.');
  if (error.code === '23514') throw new Error('Usernames are 3 to 24 lowercase letters, numbers or underscores.');
  throw new Error(error.message);
}

export async function setAdmin(userId: string, admin: boolean): Promise<void> {
  await call<void>('admin_set_admin', { target: userId, make_admin: admin });
  adminCache.delete(userId);
}

export type AccountAction =
  | { action: 'suspend' | 'unsuspend' | 'confirm_email' | 'remove_avatar' | 'delete_user' | 'send_password_reset' }
  | { action: 'set_email'; email: string }
  | { action: 'set_password'; password: string };

/** Changes someone's sign-in through the admin-users Edge Function, which holds the service key. */
export async function runAccountAction(userId: string, input: AccountAction): Promise<void> {
  const body: Record<string, unknown> = { ...input, userId };
  if (input.action === 'send_password_reset') body.redirectTo = authRedirectUrl('recovery');
  const { error } = await supabase.functions.invoke('admin-users', { body });
  if (!error) return;
  // A refusal comes back as JSON {error}; anything else (not deployed, offline) has its own message.
  const response = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
  const message = await response?.json?.().then((b) => b.error).catch(() => undefined);
  if (message) throw new Error(message);
  if (/not found|failed to send/i.test(error.message)) {
    throw new Error('The admin-users function isn’t deployed yet. See the README’s Admin dashboard section.');
  }
  throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Dates for the tables (by hand: Intl isn't on every Hermes build)
// ---------------------------------------------------------------------------

/** "19 Oct 2026", or "—" for none. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${d.getDate()} ${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. "Never" for none. */
export function timeAgo(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return 'Never';
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (Number.isNaN(minutes)) return 'Never';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return shortDate(iso);
}
