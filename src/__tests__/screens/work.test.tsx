import { fireEvent, render, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import EditionsScreen from '../../app/work/[key]';
import { getEditions } from '../../lib/bookApi';
import { edition } from '../../testing/fixtures';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: jest.fn(), useNavigation: () => ({ setOptions: jest.fn(), canGoBack: () => true, goBack: jest.fn() }) }));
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

  it('shows the 6 oldest standard editions, then the rest after Show more', async () => {
    const years = [2010, 1965, 2001, 1984, 1970, 1999, 1990, 2020];
    editions.mockResolvedValue(
      years.map((year, i) => edition({ title: `Dune ${year}`, published_date: String(year), open_library_key: `OL${i}M` })),
    );
    await render(<EditionsScreen />);
    expect(await screen.findByText('Dune 1965')).toBeOnTheScreen();
    expect(screen.getAllByText(/^Dune \d{4}$/).map((n) => n.props.children)).toEqual([
      'Dune 1965',
      'Dune 1970',
      'Dune 1984',
      'Dune 1990',
      'Dune 1999',
      'Dune 2001',
    ]);
    await fireEvent.press(screen.getByText('Show 2 more'));
    expect(screen.getByText('Dune 2010')).toBeOnTheScreen();
    expect(screen.getByText('Dune 2020')).toBeOnTheScreen();
    expect(screen.queryByText(/^Show \d+ more$/)).toBeNull();
  });

  it('shows the first 12 special editions, then the rest after Show more', async () => {
    editions.mockResolvedValue(
      Array.from({ length: 15 }, (_, i) =>
        edition({ title: `Special ${i + 1}`, edition_name: 'Collector\'s Edition', open_library_key: `OL${i}M` }),
      ),
    );
    await render(<EditionsScreen />);
    expect(await screen.findByText('Special 12')).toBeOnTheScreen();
    expect(screen.queryByText('Special 13')).toBeNull();
    await fireEvent.press(screen.getByText('Show 3 more'));
    expect(screen.getByText('Special 15')).toBeOnTheScreen();
  });

  it('has no Show more button when everything fits', async () => {
    editions.mockResolvedValue([edition({ title: 'Dune Paperback', open_library_key: 'OL1M' })]);
    await render(<EditionsScreen />);
    expect(await screen.findByText('Dune Paperback')).toBeOnTheScreen();
    expect(screen.queryByText(/^Show \d+ more$/)).toBeNull();
  });
});
