import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  acceptFriendRequest,
  findProfiles,
  getProfile,
  listFriendships,
  removeFriendship,
  sendFriendRequest,
} from '../friends';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));

const alice = { id: 'alice', username: 'alice', display_name: 'Alice', avatar_url: null };
const bob = { id: 'bob', username: 'bob', display_name: null, avatar_url: null };
const carol = { id: 'carol', username: 'carol', display_name: null, avatar_url: null };

beforeEach(() => mock.reset());

describe('listFriendships', () => {
  it('labels each friendship from the signed-in user’s side', async () => {
    mock.respond('friendships', {
      data: [
        { id: 'f1', status: 'accepted', requester: alice, addressee: bob },
        { id: 'f2', status: 'pending', requester: carol, addressee: alice },
      ],
    });
    await expect(listFriendships('alice')).resolves.toEqual([
      { id: 'f1', status: 'accepted', incoming: false, friend: bob },
      { id: 'f2', status: 'pending', incoming: true, friend: carol },
    ]);
  });

  it('asks only for friendships the user is part of', async () => {
    await listFriendships('alice');
    expect(mock.arg(mock.queries('friendships')[0], 'or')).toBe('requester_id.eq.alice,addressee_id.eq.alice');
  });

  it('returns an empty list when there are none and throws on errors', async () => {
    await expect(listFriendships('alice')).resolves.toEqual([]);
    mock.respond('friendships', { error: new Error('offline') });
    await expect(listFriendships('alice')).rejects.toThrow('offline');
  });
});

describe('findProfiles', () => {
  it('matches usernames and display names case-insensitively and leaves the user out', async () => {
    mock.respond('profiles', { data: [bob] });
    await expect(findProfiles('  BoB ', 'alice')).resolves.toEqual([bob]);
    const [q] = mock.queries('profiles');
    expect(q.calls).toEqual(
      expect.arrayContaining([['or', 'username.ilike.%bob%,display_name.ilike.%bob%'], ['neq', 'id', 'alice'], ['limit', 20]]),
    );
  });

  it('keeps punctuation that would change the filter out of it', async () => {
    await findProfiles('Sam, (R)*', 'alice');
    const [q] = mock.queries('profiles');
    expect(mock.arg(q, 'or')).toBe('username.ilike.%sam r%,display_name.ilike.%sam r%');
  });

  it('throws on errors', async () => {
    mock.respond('profiles', { error: new Error('nope') });
    await expect(findProfiles('bob', 'alice')).rejects.toThrow('nope');
  });
});

describe('friend requests', () => {
  it('sends a request from the signed-in user', async () => {
    await sendFriendRequest('alice', 'bob');
    expect(mock.arg(mock.queries('friendships')[0], 'insert')).toEqual({ requester_id: 'alice', addressee_id: 'bob' });
  });

  it('accepting only changes the status', async () => {
    await acceptFriendRequest('f2');
    const [q] = mock.queries('friendships');
    // The database only lets this column change (migration 0003); sending anything else would fail.
    expect(q.calls).toEqual([['update', { status: 'accepted' }], ['eq', 'id', 'f2']]);
  });

  it('removes a friendship by id', async () => {
    await removeFriendship('f1');
    expect(mock.queries('friendships')[0].calls).toEqual([['delete'], ['eq', 'id', 'f1']]);
  });

  it.each([
    ['sendFriendRequest', () => sendFriendRequest('alice', 'bob')],
    ['acceptFriendRequest', () => acceptFriendRequest('f1')],
    ['removeFriendship', () => removeFriendship('f1')],
  ])('%s throws on errors', async (_name, run) => {
    mock.respond('friendships', { error: new Error('denied') });
    await expect(run()).rejects.toThrow('denied');
  });
});

describe('getProfile', () => {
  it('returns the profile or null', async () => {
    mock.respond('profiles', { data: bob });
    await expect(getProfile('bob')).resolves.toEqual(bob);
    await expect(getProfile('ghost')).resolves.toBeNull();
  });
});
