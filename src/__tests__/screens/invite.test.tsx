import { fireEvent, render, screen } from '@testing-library/react-native';

import InviteScreen from '../../app/invite/[id]';
import { getProfile, listFriendships, sendFriendRequest } from '../../lib/friends';

let mockId = 'u2';
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { replace: jest.fn(), navigate: jest.fn() },
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: mockId }),
    useNavigation: () => ({ setOptions: jest.fn(), canGoBack: () => false, goBack: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('../../lib/friends', () => ({
  getProfile: jest.fn(),
  listFriendships: jest.fn(),
  sendFriendRequest: jest.fn(),
  acceptFriendRequest: jest.fn(),
}));

const sam = { id: 'u2', username: 'sam', display_name: 'Sam Carter', avatar_url: null };

beforeEach(() => {
  jest.clearAllMocks();
  mockId = 'u2';
  (getProfile as jest.Mock).mockResolvedValue(sam);
  (listFriendships as jest.Mock).mockResolvedValue([]);
});

describe('friend invite link', () => {
  it('sends a friend request to whoever shared the link', async () => {
    (sendFriendRequest as jest.Mock).mockResolvedValue(undefined);
    await render(<InviteScreen />);
    await fireEvent.press(await screen.findByText('Add Sam Carter as a friend'));
    expect(sendFriendRequest).toHaveBeenCalledWith('me', 'u2');
  });

  it('says when you are already friends', async () => {
    (listFriendships as jest.Mock).mockResolvedValue([{ id: 'f1', status: 'accepted', incoming: false, friend: sam }]);
    await render(<InviteScreen />);
    expect(await screen.findByText('You and Sam Carter are already friends.')).toBeOnTheScreen();
  });

  it('recognises your own link', async () => {
    mockId = 'me';
    (getProfile as jest.Mock).mockResolvedValue({ ...sam, id: 'me' });
    await render(<InviteScreen />);
    expect(await screen.findByText('This is your own invite link. Send it to a friend so they can add you.')).toBeOnTheScreen();
  });
});
