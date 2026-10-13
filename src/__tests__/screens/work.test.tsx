import { render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import EditionsScreen from '../../app/work/[key]';
import { getEditions } from '../../lib/bookApi';
import { edition } from '../../testing/fixtures';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: jest.fn() }));
jest.mock('../../lib/bookApi', () => ({ ...jest.requireActual('../../lib/bookApi'), getEditions: jest.fn() }));

// The icon font needs expo-asset, which isn't installed for tests; the icons don't matter here.
jest.mock('@expo/vector-icons/Ionicons', () => () => null);

const editions = getEditions as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({ key: 'OL1W', title: 'Dune', authors: 'Frank Herbert' });
});

/** The given texts in the order they appear on screen. */
const order = (...texts: string[]) =>
  screen.getAllByText(new RegExp(`^(${texts.join('|')})$`)).map((node) => node.props.children);

describe('editions screen', () => {
  it('lists standard editions under their header before the special editions', async () => {
    editions.mockResolvedValue([
      edition({ title: 'Dune Deluxe', edition_name: 'Deluxe Edition', open_library_key: 'OL2M' }),
      edition({ title: 'Dune Paperback', open_library_key: 'OL1M' }),
    ]);
    await render(<EditionsScreen />);
    expect(await screen.findByText('Standard Editions')).toBeOnTheScreen();
    expect(order('Standard Editions', 'Special Editions', 'Dune Paperback', 'Dune Deluxe')).toEqual([
      'Standard Editions',
      'Dune Paperback',
      'Special Editions',
      'Dune Deluxe',
    ]);
  });

  it('hides the special editions header when there are none', async () => {
    editions.mockResolvedValue([edition({ title: 'Dune Paperback', open_library_key: 'OL1M' })]);
    await render(<EditionsScreen />);
    expect(await screen.findByText('Standard Editions')).toBeOnTheScreen();
    expect(screen.queryByText('Special Editions')).toBeNull();
  });

  it('hides the standard editions header when every edition is special', async () => {
    editions.mockResolvedValue([edition({ title: 'Dune Deluxe', edition_name: 'Deluxe Edition', open_library_key: 'OL2M' })]);
    await render(<EditionsScreen />);
    expect(await screen.findByText('Special Editions')).toBeOnTheScreen();
    expect(screen.queryByText('Standard Editions')).toBeNull();
  });
});
