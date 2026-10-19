import { fireEvent, render, screen } from '@testing-library/react-native';

import StatsScreen from '../../app/(tabs)/stats';
import { getReadBooks } from '../../lib/collection';
import { openShelfBook } from '../../lib/openBook';
import { userBook } from '../../testing/fixtures';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    useNavigation: () => ({ setOptions: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/collection', () => ({ getReadBooks: jest.fn() }));
jest.mock('../../lib/openBook', () => ({ openShelfBook: jest.fn() }));
jest.mock('../../components/stats/PeriodChart', () => ({ PeriodChart: () => null }));

beforeEach(() => jest.clearAllMocks());

describe('statistics', () => {
  it('lists the finished books with no finish date, so a date can be added', async () => {
    const undated = userBook({ id: 'copy-2', reading_status: 'read', finished_at: null });
    (getReadBooks as jest.Mock).mockResolvedValue([userBook({ reading_status: 'read', finished_at: '2026-03-02' }), undated]);
    await render(<StatsScreen />);
    await fireEvent.press(await screen.findByText('Show which book'));
    await fireEvent.press(screen.getByRole('link', { name: /Pride and Prejudice/ }));
    expect(openShelfBook).toHaveBeenCalledWith(undated, null, 'covers');
  });

  it('offers Try again when loading fails', async () => {
    (getReadBooks as jest.Mock).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue([]);
    await render(<StatsScreen />);
    expect(await screen.findByText("Couldn't load your statistics")).toBeOnTheScreen();
    expect(screen.getByText('You seem to be offline. Check your connection and try again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Try again'));
    expect(getReadBooks).toHaveBeenCalledTimes(2);
  });
});
