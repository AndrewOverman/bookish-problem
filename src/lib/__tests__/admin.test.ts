import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  checkIsAdmin,
  deleteErrors,
  describeMonth,
  filterUsers,
  getUserDetail,
  isSuspended,
  listErrors,
  monthlyPeriods,
  rangeStart,
  resetAdminCache,
  runAccountAction,
  setAdmin,
  shortDate,
  timeAgo,
  updateUserProfile,
  type AdminUser,
} from '../admin';

const mock = createSupabaseMock();
const mockFunctions = { invoke: jest.fn() };
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({
  get supabase() {
    return { ...mock.client, functions: mockFunctions };
  },
  isSupabaseConfigured: true,
}));
jest.mock('expo-linking', () => ({
  createURL: (path: string, { queryParams }: { queryParams?: Record<string, string> } = {}) =>
    `bookishproblem://${path}${queryParams ? `?${new URLSearchParams(queryParams)}` : ''}`,
}));

beforeEach(() => {
  mock.reset();
  resetAdminCache();
  jest.clearAllMocks();
});

const now = new Date('2026-10-19T12:00:00Z');

const user = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u',
  username: 'u',
  display_name: null,
  avatar_url: null,
  email: 'u@example.com',
  created_at: '2026-01-01T00:00:00Z',
  last_sign_in_at: null,
  email_confirmed_at: '2026-01-01T00:00:00Z',
  banned_until: null,
  is_admin: false,
  has_plus: false,
  library_count: 0,
  wishlist_count: 0,
  read_count: 0,
  reading_count: 0,
  friends_count: 0,
  clubs_count: 0,
  errors_7d: 0,
  ...over,
});

describe('who is an admin', () => {
  it('asks the database once per person', async () => {
    mock.respond('rpc:is_admin', { data: true });
    await expect(checkIsAdmin('me')).resolves.toBe(true);
    await expect(checkIsAdmin('me')).resolves.toBe(true);
    expect(mock.queries('rpc:is_admin')).toHaveLength(1);
  });

  it('is nobody when signed out, or before the migration has run', async () => {
    await expect(checkIsAdmin(undefined)).resolves.toBe(false);
    mock.respond('rpc:is_admin', { error: { message: 'function is_admin() does not exist' } });
    await expect(checkIsAdmin('me')).resolves.toBe(false);
    // Once the migration is in, the next check finds out.
    mock.respond('rpc:is_admin', { data: true });
    await expect(checkIsAdmin('me')).resolves.toBe(true);
  });

  it('asks again after an admin changes someone’s access', async () => {
    mock.respond('rpc:is_admin', { data: false });
    await checkIsAdmin('sam');
    await setAdmin('sam', true);
    expect(mock.arg(mock.queries('rpc:admin_set_admin')[0], 'rpc', 1)).toEqual({ target: 'sam', make_admin: true });
    mock.respond('rpc:is_admin', { data: true });
    await expect(checkIsAdmin('sam')).resolves.toBe(true);
  });
});

describe('the users table', () => {
  const users = [
    user({ id: 'a', username: 'alice', display_name: 'Alice', created_at: '2026-01-01T00:00:00Z', library_count: 3, last_sign_in_at: '2026-10-18T00:00:00Z' }),
    user({ id: 'b', username: 'bob', email: 'bob@books.test', created_at: '2026-05-01T00:00:00Z', library_count: 9, banned_until: '2126-01-01T00:00:00Z' }),
    user({ id: 'c', username: 'carol', created_at: '2026-09-01T00:00:00Z', email_confirmed_at: null, is_admin: true, read_count: 4 }),
  ];
  const ids = (list: AdminUser[]) => list.map((u) => u.id);

  it('searches names, usernames and emails', () => {
    expect(ids(filterUsers(users, 'ALI', 'all', 'newest', now))).toEqual(['a']);
    expect(ids(filterUsers(users, 'books.test', 'all', 'newest', now))).toEqual(['b']);
  });

  it('filters to active, suspended, unconfirmed or admin accounts', () => {
    expect(ids(filterUsers(users, '', 'active', 'newest', now))).toEqual(['a']);
    expect(ids(filterUsers(users, '', 'suspended', 'newest', now))).toEqual(['b']);
    expect(ids(filterUsers(users, '', 'unconfirmed', 'newest', now))).toEqual(['c']);
    expect(ids(filterUsers(users, '', 'admins', 'newest', now))).toEqual(['c']);
  });

  it('sorts by newest, library size, books read or name', () => {
    expect(ids(filterUsers(users, '', 'all', 'newest', now))).toEqual(['c', 'b', 'a']);
    expect(ids(filterUsers(users, '', 'all', 'library', now))).toEqual(['b', 'a', 'c']);
    expect(ids(filterUsers(users, '', 'all', 'read', now))[0]).toBe('c');
    expect(ids(filterUsers(users, '', 'all', 'name', now))).toEqual(['a', 'b', 'c']);
  });

  it('counts a suspension only while it lasts', () => {
    expect(isSuspended({ banned_until: '2026-10-20T00:00:00Z' }, now)).toBe(true);
    expect(isSuspended({ banned_until: '2026-10-01T00:00:00Z' }, now)).toBe(false);
    expect(isSuspended({ banned_until: null }, now)).toBe(false);
  });
});

describe('charts and dates', () => {
  const months = [
    { month: '2025-11', count: 1 },
    { month: '2026-10', count: 4 },
  ];

  it('turns monthly counts into labelled bars', () => {
    expect(monthlyPeriods(months)).toEqual([
      { label: 'Nov', books: 1, pages: 0 },
      { label: 'Oct', books: 4, pages: 0 },
    ]);
    expect(monthlyPeriods(null)).toEqual([]);
    expect(describeMonth(months)('Nov')).toBe('November 2025');
  });

  it('writes dates and times ago', () => {
    expect(shortDate('2026-03-05T10:00:00Z')).toBe('5 Mar 2026');
    expect(shortDate(null)).toBe('—');
    expect(timeAgo(null, now)).toBe('Never');
    expect(timeAgo('2026-10-19T11:59:40Z', now)).toBe('just now');
    expect(timeAgo('2026-10-19T11:15:00Z', now)).toBe('45 min ago');
    expect(timeAgo('2026-10-19T07:00:00Z', now)).toBe('5 h ago');
    expect(timeAgo('2026-10-18T11:00:00Z', now)).toBe('1 day ago');
    expect(timeAgo('2026-01-02T11:00:00Z', now)).toBe('2 Jan 2026');
  });

  it('starts each error range at the right time', () => {
    expect(rangeStart('24h', now)).toBe('2026-10-18T12:00:00.000Z');
    expect(rangeStart('7d', now)).toBe('2026-10-12T12:00:00.000Z');
    expect(rangeStart('all', now)).toBeNull();
  });
});

describe('the error log', () => {
  it('filters by words, kind, platform, person and time, newest first', async () => {
    mock.respond('app_errors', { data: [{ id: 'e1' }] });
    await expect(
      listErrors({ search: 'save, (tags)', kinds: ['crash', 'shown'], platform: 'ios', userId: 'u1', range: '24h', before: '2026-10-19T11:00:00Z' }, now),
    ).resolves.toEqual([{ id: 'e1' }]);
    const query = mock.queries('app_errors')[0];
    // Commas and brackets would break PostgREST's or() filter, so they're dropped.
    expect(mock.arg(query, 'or')).toBe('message.ilike.*save tags*,screen.ilike.*save tags*');
    expect(query.calls).toEqual(
      expect.arrayContaining([
        ['in', 'kind', ['crash', 'shown']],
        ['eq', 'platform', 'ios'],
        ['eq', 'user_id', 'u1'],
        ['gte', 'created_at', '2026-10-18T12:00:00.000Z'],
        ['lt', 'created_at', '2026-10-19T11:00:00Z'],
        ['order', 'created_at', { ascending: false }],
        ['limit', 50],
      ]),
    );
    expect(mock.arg(query, 'select')).toContain('user:profiles(id, username, display_name)');
  });

  it('leaves out filters that aren’t set', async () => {
    await listErrors({ range: 'all' }, now);
    const methods = mock.queries('app_errors')[0].calls.map((c) => c[0]);
    expect(methods).toEqual(['select', 'order', 'limit']);
  });

  it('clears chosen errors', async () => {
    await deleteErrors([]);
    expect(mock.queries('app_errors')).toHaveLength(0);
    await deleteErrors(['e1', 'e2']);
    expect(mock.queries('app_errors')[0].calls).toEqual([['delete'], ['in', 'id', ['e1', 'e2']]]);
  });

  it('passes on the database’s refusal', async () => {
    mock.respond('app_errors', { error: { message: 'permission denied for table app_errors' } });
    await expect(listErrors({}, now)).rejects.toThrow('permission denied');
  });
});

describe('managing accounts', () => {
  it('loads one person’s details', async () => {
    mock.respond('rpc:admin_user_detail', { data: { user: { id: 'u1' } } });
    await expect(getUserDetail('u1')).resolves.toEqual({ user: { id: 'u1' } });
    expect(mock.arg(mock.queries('rpc:admin_user_detail')[0], 'rpc', 1)).toEqual({ target: 'u1' });
  });

  it('saves a profile, and explains a taken or malformed username', async () => {
    await updateUserProfile('u1', 'sam', 'Sam');
    expect(mock.arg(mock.queries('rpc:admin_update_profile')[0], 'rpc', 1)).toEqual({
      target: 'u1',
      new_username: 'sam',
      new_display_name: 'Sam',
    });
    mock.respond('rpc:admin_update_profile', { error: { code: '23505', message: 'duplicate key' } });
    await expect(updateUserProfile('u1', 'bob', '')).rejects.toThrow('That username is taken.');
    mock.respond('rpc:admin_update_profile', { error: { code: '23514', message: 'check' } });
    await expect(updateUserProfile('u1', 'x', '')).rejects.toThrow(/3 to 24/);
  });

  it('sends sign-in changes to the admin-users function', async () => {
    mockFunctions.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    await runAccountAction('u1', { action: 'suspend' });
    expect(mockFunctions.invoke).toHaveBeenCalledWith('admin-users', { body: { action: 'suspend', userId: 'u1' } });
  });

  it('sends reset links back to the app’s set-a-new-password screen', async () => {
    mockFunctions.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    await runAccountAction('u1', { action: 'send_password_reset' });
    expect(mockFunctions.invoke.mock.calls[0][1].body.redirectTo).toBe('bookishproblem://auth/callback?flow=recovery');
  });

  it('shows the function’s own reason when it refuses', async () => {
    mockFunctions.invoke.mockResolvedValue({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: 'You can’t suspend your own account.' }) } },
    });
    await expect(runAccountAction('me', { action: 'suspend' })).rejects.toThrow('You can’t suspend your own account.');
  });

  it('says when the function hasn’t been deployed', async () => {
    mockFunctions.invoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request to the Edge Function' } });
    await expect(runAccountAction('u1', { action: 'unsuspend' })).rejects.toThrow(/isn’t deployed yet/);
  });
});
