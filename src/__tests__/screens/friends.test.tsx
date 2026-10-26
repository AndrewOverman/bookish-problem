import { fireEvent, render, screen } from '@testing-library/react-native';

import FriendsScreen from '../../app/(tabs)/friends';
import { findProfiles, listFriendships } from '../../lib/friends';
import { shareInvite } from '../../lib/invite';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn() },
    useNavigation: () => ({ setOptions: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {}, supabaseUrl: 'https://test.supabase.co' }));
jest.mock('../../lib/friends', () => ({
  listFriendships: jest.fn(),
  findProfiles: jest.fn(),
  acceptFriendRequest: jest.fn(),
  removeFriendship: jest.fn(),
  sendFriendRequest: jest.fn(),
}));
jest.mock('../../lib/profile', () => ({
  ...jest.requireActual('../../lib/profile'),
  useMyProfile: () => ({ id: 'me', username: 'andrew', display_name: 'Andrew', avatar_url: null }),
}));
jest.mock('../../lib/invite', () => ({ shareInvite: jest.fn() }));

const sam = { id: 'u2', username: 'sam', display_name: 'Sam Carter', avatar_url: 'https://test.supabase.co/storage/v1/object/public/avatars/u2/avatar-1.jpg' };

beforeEach(() => {
  jest.clearAllMocks();
  (listFriendships as jest.Mock).mockResolvedValue([{ id: 'f1', status: 'accepted', incoming: false, friend: sam }]);
  (findProfiles as jest.Mock).mockResolvedValue([]);
});

describe('friends screen', () => {
  it("shows friends' profile pictures", async () => {
    await render(<FriendsScreen />);
    expect(await screen.findByText('Sam Carter')).toBeOnTheScreen();
    expect(screen.getByTestId('avatar-image').props.source).toEqual({ uri: sam.avatar_url });
  });

  it("shows a letter instead of a picture hosted anywhere else", async () => {
    (listFriendships as jest.Mock).mockResolvedValue([
      { id: 'f1', status: 'accepted', incoming: false, friend: { ...sam, avatar_url: 'https://tracker.example.com/pixel.gif' } },
    ]);
    await render(<FriendsScreen />);
    expect(await screen.findByText('Sam Carter')).toBeOnTheScreen();
    expect(screen.queryByTestId('avatar-image')).toBeNull();
    expect(screen.getByTestId('avatar-letter')).toBeOnTheScreen();
  });

  it('says when nobody matches a search, and ignores a blank one', async () => {
    await render(<FriendsScreen />);
    const box = screen.getByLabelText('Search by name or username');
    await fireEvent.changeText(box, '   ');
    await fireEvent(box, 'submitEditing');
    expect(findProfiles).not.toHaveBeenCalled();

    await fireEvent.changeText(box, 'nobody');
    await fireEvent(box, 'submitEditing');
    expect(findProfiles).toHaveBeenCalledWith('nobody', 'me');
    expect(await screen.findByText('No one found for “nobody”.')).toBeOnTheScreen();
  });

  it('clears an old error once something works', async () => {
    (findProfiles as jest.Mock).mockRejectedValueOnce(new Error('Network down'));
    await render(<FriendsScreen />);
    const box = screen.getByLabelText('Search by name or username');
    await fireEvent.changeText(box, 'sam');
    await fireEvent(box, 'submitEditing');
    expect(await screen.findByText('Network down')).toBeOnTheScreen();
    await fireEvent(box, 'submitEditing');
    expect(await screen.findByText('No one found for “sam”.')).toBeOnTheScreen();
    expect(screen.queryByText('Network down')).toBeNull();
  });

  it('invites someone who is not on the app with a link', async () => {
    (shareInvite as jest.Mock).mockResolvedValue('copied');
    await render(<FriendsScreen />);
    await fireEvent.press(await screen.findByText('Invite a friend'));
    expect(shareInvite).toHaveBeenCalledWith('me', 'Andrew');
    expect(await screen.findByText('Invite link copied. Paste it in a message to a friend.')).toBeOnTheScreen();
  });
});
