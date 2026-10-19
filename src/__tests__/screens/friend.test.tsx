import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import FriendScreen from '../../app/friend/[id]';
import { listFriendships, removeFriendship } from '../../lib/friends';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  useLocalSearchParams: () => ({ id: 'u2' }),
  // Draws the header's right-hand button in place, as the navigator would.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => React.ReactNode } }) => options.headerRight?.() ?? null },
}));
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/friends', () => ({
  getProfile: jest.fn().mockResolvedValue({ id: 'u2', username: 'sam', display_name: 'Sam Carter', avatar_url: null }),
  listFriendships: jest.fn(),
  removeFriendship: jest.fn(),
}));
jest.mock('../../lib/preferences', () => ({ useShelfDisplay: () => ({ display: 'spines' }) }));
jest.mock('../../lib/useShelf', () => ({ useShelf: () => ({ items: [], loading: false, error: null, reload: jest.fn() }) }));
jest.mock('../../components/bookshelf/Bookshelf', () => ({ Bookshelf: () => null }));
jest.mock('../../components/ShelfList', () => ({ ShelfList: () => null }));
jest.mock('../../components/layout', () => {
  const { View } = jest.requireActual('react-native');
  return { Page: View, DetailHeader: () => null, useDetailNav: jest.fn(), useIsWide: () => false };
});

const sam = { id: 'u2', username: 'sam', display_name: 'Sam Carter', avatar_url: null };

beforeEach(() => {
  jest.clearAllMocks();
  (listFriendships as jest.Mock).mockResolvedValue([{ id: 'f1', status: 'accepted', incoming: false, friend: sam }]);
});

/** The phone header's Remove button, once the friendship has loaded. */
async function pressHeaderRemove() {
  await fireEvent.press(await screen.findByLabelText('Remove Sam Carter as a friend'));
}

describe("friend's library, removing a friend", () => {
  it('asks first, then removes the friendship and returns to Friends', async () => {
    (removeFriendship as jest.Mock).mockResolvedValue(undefined);
    const page = await render(<FriendScreen />);
    await pressHeaderRemove();
    expect(await page.findByText('Remove Sam Carter?')).toBeOnTheScreen();
    await fireEvent.press(page.getByText('Remove'));
    expect(removeFriendship).toHaveBeenCalledWith('f1');
    expect(router.navigate).toHaveBeenCalledWith('/friends');
  });

  it('keeps the friend on Cancel', async () => {
    const page = await render(<FriendScreen />);
    await pressHeaderRemove();
    await fireEvent.press(await page.findByText('Cancel'));
    expect(removeFriendship).not.toHaveBeenCalled();
  });

  it('shows an error in the dialog when removing fails', async () => {
    (removeFriendship as jest.Mock).mockRejectedValue(new Error('offline'));
    const page = await render(<FriendScreen />);
    await pressHeaderRemove();
    await fireEvent.press(await page.findByText('Remove'));
    expect(await page.findByText("Couldn't remove this friend. Check your connection and try again.")).toBeOnTheScreen();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('offers nothing to remove for someone who is not a friend', async () => {
    (listFriendships as jest.Mock).mockResolvedValue([]);
    await render(<FriendScreen />);
    await screen.findByText('Library');
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByLabelText('Remove Sam Carter as a friend')).toBeNull();
  });
});
