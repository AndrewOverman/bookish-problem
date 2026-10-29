import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import AdminOverviewScreen from '../../app/admin';
import AdminErrorsScreen from '../../app/admin/errors';
import AdminUserScreen from '../../app/admin/users/[id]';
import AdminUsersScreen from '../../app/admin/users';
import {
  getAppStats,
  getErrorGroups,
  getUserDetail,
  listErrors,
  listUsers,
  runAccountAction,
  updateUserProfile,
  useIsAdmin,
  type AdminUser,
  type AppStats,
  type UserDetail,
} from '../../lib/admin';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), navigate: jest.fn(), replace: jest.fn(), setParams: jest.fn() },
    usePathname: () => '/admin',
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ setOptions: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('expo-linking', () => ({ createURL: () => 'bookishproblem://auth/callback' }));
jest.mock('../../lib/admin', () => ({
  ...jest.requireActual('../../lib/admin'),
  useIsAdmin: jest.fn(() => true),
  getAppStats: jest.fn(),
  listUsers: jest.fn(),
  getUserDetail: jest.fn(),
  listErrors: jest.fn(async () => []),
  getErrorGroups: jest.fn(async () => []),
  runAccountAction: jest.fn(async () => {}),
  updateUserProfile: jest.fn(async () => {}),
  setAdmin: jest.fn(async () => {}),
}));

const months = (counts: number[]) => counts.map((count, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, count }));

const stats: AppStats = {
  users: 1234,
  new_users_7d: 12,
  new_users_30d: 40,
  active_users_7d: 300,
  active_users_30d: 800,
  suspended_users: 1,
  unconfirmed_users: 5,
  plus_members: 9,
  paying_subscribers: 7,
  trials_running: 2,
  editions: 9000,
  library_copies: 15000,
  wishlist_items: 2000,
  books_read: 7000,
  status_counts: { reading: 50, read: 7000 },
  loans: 30,
  friendships: 400,
  friend_requests: 8,
  clubs: 20,
  club_members: 90,
  club_invites: 6,
  polls: 15,
  votes: 60,
  posts: 120,
  errors_24h: 3,
  errors_7d: 10,
  signups_by_month: months([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  books_added_by_month: months([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5]),
  books_finished_by_month: months([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]),
  top_books: [{ id: 'b1', title: 'Dune', authors: ['Frank Herbert'], cover_url: null, isbn13: '9780441013593', owners: 42 }],
  top_wished: [],
};

const person = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u1',
  username: 'sam',
  display_name: 'Sam Carter',
  avatar_url: null,
  email: 'sam@example.com',
  created_at: '2026-01-01T00:00:00Z',
  last_sign_in_at: null,
  email_confirmed_at: '2026-01-01T00:00:00Z',
  banned_until: null,
  is_admin: false,
  has_plus: false,
  library_count: 12,
  wishlist_count: 3,
  read_count: 7,
  reading_count: 1,
  friends_count: 2,
  clubs_count: 1,
  errors_7d: 0,
  ...over,
});

const detail = (over: Partial<AdminUser> = {}): UserDetail => ({
  user: person(over),
  status_counts: { want_to_read: 4 },
  pages_read: 2100,
  average_rating: 4.5,
  finished_by_year: [{ year: 2026, count: 7 }],
  books_added_by_month: months([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3]),
  loans: 1,
  custom_statuses: 0,
  posts: 2,
  pending_requests: 0,
  recent_books: [],
  clubs: [{ id: 'c1', name: 'Tuesday readers', status: 'joined', owner: true }],
  friends: [],
  recent_errors: [],
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  jest.mocked(useIsAdmin).mockReturnValue(true);
});

describe('admin dashboard', () => {
  it('turns away anyone who isn’t an admin without loading anything', async () => {
    jest.mocked(useIsAdmin).mockReturnValue(false);
    await render(<AdminUsersScreen />);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Search by name/)).toBeNull();
  });

  it('shows app-wide totals and the most collected books', async () => {
    jest.mocked(getAppStats).mockResolvedValue(stats);
    await render(<AdminOverviewScreen />);
    expect(await screen.findByLabelText('Users: 1,234, 12 new this week')).toBeTruthy();
    expect(screen.getByLabelText('Errors today: 3, 10 this week')).toBeTruthy();
    expect(screen.getByText('Sign-ups per month')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Dune, 42 libraries'));
    expect(router.push).toHaveBeenCalledWith('/book/9780441013593');
    await fireEvent.press(screen.getByLabelText('Errors today: 3, 10 this week'));
    expect(router.push).toHaveBeenCalledWith('/admin/errors');
  });

  it('lists users, searches them, and opens one', async () => {
    jest.mocked(listUsers).mockResolvedValue([
      person({}),
      person({ id: 'u2', username: 'jo', display_name: 'Jo', email: 'jo@example.com', banned_until: '2126-01-01T00:00:00Z' }),
    ]);
    await render(<AdminUsersScreen />);
    expect(await screen.findByText('Sam Carter')).toBeTruthy();
    // The filter chip, and Jo's badge.
    expect(screen.getAllByText('Suspended')).toHaveLength(2);

    await fireEvent.changeText(screen.getByLabelText('Search users'), 'jo@');
    expect(screen.queryByText('Sam Carter')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Jo, jo@example.com'));
    expect(router.push).toHaveBeenCalledWith('/admin/users/u2');
  });

  it('shows one person’s numbers and saves profile fixes', async () => {
    mockParams = { id: 'u1' };
    jest.mocked(getUserDetail).mockResolvedValue(detail());
    await render(<AdminUserScreen />);
    expect(await screen.findByLabelText('Finished: 7, 2,100 pages')).toBeTruthy();
    expect(screen.getByText('Tuesday readers')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Display name'), 'Samantha Carter');
    await fireEvent.press(screen.getByText('Save profile'));
    expect(updateUserProfile).toHaveBeenCalledWith('u1', 'sam', 'Samantha Carter');
    expect(await screen.findByText('Profile saved.')).toBeTruthy();
  });

  it('asks before suspending someone, then suspends them', async () => {
    mockParams = { id: 'u1' };
    jest.mocked(getUserDetail).mockResolvedValue(detail());
    await render(<AdminUserScreen />);
    await fireEvent.press(await screen.findByText('Suspend'));
    expect(runAccountAction).not.toHaveBeenCalled();
    expect(screen.getByText('Suspend Sam Carter?')).toBeTruthy();
    const buttons = screen.getAllByText('Suspend');
    await fireEvent.press(buttons[buttons.length - 1]);
    expect(runAccountAction).toHaveBeenCalledWith('u1', { action: 'suspend' });
  });

  it('won’t offer to suspend or delete your own account', async () => {
    mockParams = { id: 'me' };
    jest.mocked(getUserDetail).mockResolvedValue(detail({ id: 'me', is_admin: true }));
    await render(<AdminUserScreen />);
    expect(await screen.findByText(/This is your own account/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Delete account'));
    expect(screen.queryByText(/Delete .* account\?/)).toBeNull();
  });

  it('lists errors with the most common first, and filters them', async () => {
    jest.mocked(getErrorGroups).mockResolvedValue([
      { message: 'Network request failed', kind: 'shown', occurrences: 14, people: 5, last_seen: new Date().toISOString() },
    ]);
    jest.mocked(listErrors).mockResolvedValue([
      {
        id: 'e1',
        user_id: 'u1',
        kind: 'crash',
        message: 'Cannot read property title of undefined',
        stack: 'at BookScreen',
        screen: '/book/123',
        platform: 'ios',
        app_version: '1.0.0',
        context: null,
        created_at: new Date().toISOString(),
        user: { id: 'u1', username: 'sam', display_name: 'Sam Carter' },
      },
    ]);
    await render(<AdminErrorsScreen />);
    expect(await screen.findByText('Cannot read property title of undefined')).toBeTruthy();
    expect(screen.getByLabelText('Network request failed, 14 times')).toBeTruthy();
    expect(listErrors).toHaveBeenLastCalledWith({ search: '', range: '7d', kinds: [], platform: null, userId: null });

    // Opening an error shows its stack trace.
    await fireEvent.press(screen.getByText('Cannot read property title of undefined'));
    expect(screen.getByText('at BookScreen')).toBeTruthy();

    await fireEvent.press(screen.getByText('Crashes'));
    await fireEvent.press(within(screen.getByLabelText('Platform')).getByText('iOS'));
    expect(listErrors).toHaveBeenLastCalledWith({ search: '', range: '7d', kinds: ['crash'], platform: 'ios', userId: null });

    // Tapping the person narrows the log to them.
    await fireEvent.press(screen.getByText('Sam Carter'));
    expect(router.setParams).toHaveBeenCalledWith({ user: 'u1' });
  });

  it('shows one person’s errors when opened from their account', async () => {
    mockParams = { user: 'u1' };
    jest.mocked(listErrors).mockResolvedValue([]);
    await render(<AdminErrorsScreen />);
    expect(await screen.findByText('Only errors from one person')).toBeTruthy();
    expect(listErrors).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'u1' }));
    expect(getErrorGroups).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Show everyone'));
    expect(router.setParams).toHaveBeenCalledWith({ user: '' });
  });
});
