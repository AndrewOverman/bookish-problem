import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  describeCard,
  getActivitySharing,
  setActivitySharing,
  takeFriendActivity,
  toActivityCards,
  type FriendActivity,
} from '../friendActivity';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));

beforeEach(() => mock.reset());

let n = 0;
function event(overrides: Partial<FriendActivity>): FriendActivity {
  n += 1;
  return {
    id: `e${n}`,
    kind: 'started',
    happened_at: `2026-10-13T10:${String(n).padStart(2, '0')}:00Z`,
    user_book_id: `ub${n}`,
    friend_id: 'maya',
    friend_username: 'maya',
    friend_display_name: 'Maya',
    friend_avatar_url: null,
    book_title: `Book ${n}`,
    book_cover_url: null,
    ...overrides,
  };
}

describe('takeFriendActivity', () => {
  it('returns what the database hands back', async () => {
    const rows = [event({})];
    mock.respond('rpc:take_friend_activity', { data: rows });
    await expect(takeFriendActivity()).resolves.toEqual(rows);
    expect(mock.queries('rpc:take_friend_activity')).toHaveLength(1);
  });

  it('shows nothing when the database function is missing or fails', async () => {
    mock.respond('rpc:take_friend_activity', { error: { message: 'function does not exist' } });
    await expect(takeFriendActivity()).resolves.toEqual([]);
  });
});

describe('toActivityCards', () => {
  it('puts the newest news first', () => {
    const older = event({ book_title: 'Dune', happened_at: '2026-10-12T09:00:00Z' });
    const newer = event({ book_title: 'The Hobbit', kind: 'finished', happened_at: '2026-10-13T09:00:00Z' });
    expect(toActivityCards([older, newer]).map(describeCard)).toEqual([
      'Maya finished The Hobbit',
      'Maya started Dune',
    ]);
  });

  it('shows a book a friend started and finished once, as finished', () => {
    const started = event({ user_book_id: 'hobbit', book_title: 'The Hobbit', kind: 'started' });
    const finished = event({ user_book_id: 'hobbit', book_title: 'The Hobbit', kind: 'finished' });
    expect(toActivityCards([started, finished]).map(describeCard)).toEqual(['Maya finished The Hobbit']);
  });

  it('folds anything past three into an "and N more" card', () => {
    const cards = toActivityCards([1, 2, 3, 4, 5].map(() => event({})));
    expect(cards).toHaveLength(4);
    expect(cards[3]).toEqual({ type: 'more', id: 'more', count: 2 });
    expect(describeCard(cards[3])).toBe('and 2 more from your friends');
  });

  it('uses the username when a friend has no display name', () => {
    const [card] = toActivityCards([
      event({ friend_display_name: ' ', friend_username: 'sam_reads', book_title: 'Dune' }),
    ]);
    expect(describeCard(card)).toBe('sam_reads started Dune');
  });

  it('is empty when there is no news', () => {
    expect(toActivityCards([])).toEqual([]);
  });
});

describe('activity sharing', () => {
  it('is on unless the user turned it off', async () => {
    await expect(getActivitySharing('alice')).resolves.toBe(true);
    mock.respond('activity_settings', { data: { share: false } });
    await expect(getActivitySharing('alice')).resolves.toBe(false);
  });

  it('is unknown, not on, when the setting can’t be read', async () => {
    mock.respond('activity_settings', { data: null, error: { code: 'PGRST205', message: 'missing table' } });
    await expect(getActivitySharing('alice')).resolves.toBeNull();
  });

  it('saves the switch on the user’s own settings row', async () => {
    await setActivitySharing('alice', false);
    const [query] = mock.queries('activity_settings');
    expect(mock.arg(query, 'upsert')).toEqual({ user_id: 'alice', share: false });
  });

  it('reports a failed save', async () => {
    mock.respond('activity_settings', { error: new Error('offline') });
    await expect(setActivitySharing('alice', true)).rejects.toThrow('offline');
  });
});
