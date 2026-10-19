import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Search from '../../app/(tabs)/search';
import { getSeriesWorks, searchWorks } from '../../lib/bookApi';
import { getCopiesOfWorks, getOwnedEditions } from '../../lib/collection';
import { book, userBook } from '../../testing/fixtures';
import type { Work } from '../../lib/types';

// Runs the screen's focus effect on mount; leaveScreen() runs its cleanup, as navigating away does.
let leaveScreen = () => {};
// Route params, as a series link sets them. setParams merges into them like the real navigator.
let mockParams: Record<string, string | undefined> = {};
const mockSetParams = jest.fn((next: Record<string, string | undefined>) => {
  mockParams = { ...mockParams, ...next };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  // One navigation object, as the real hook returns for the life of the screen.
  const navigation = { setOptions: jest.fn(), setParams: (next: Record<string, string | undefined>) => mockSetParams(next) };
  return {
    router: { push: jest.fn() },
    useLocalSearchParams: () => mockParams,
    useNavigation: () => navigation,
    useFocusEffect: (effect: () => (() => void) | void) =>
      useEffect(() => {
        const cleanup = effect();
        leaveScreen = () => cleanup?.();
        return cleanup;
      }, [effect]),
  };
});
jest.mock('../../lib/bookApi', () => ({
  ...jest.requireActual('../../lib/bookApi'),
  searchWorks: jest.fn(),
  getSeriesWorks: jest.fn(),
}));
const mockAuth = { session: { user: { id: 'user-alice' } } as unknown };
jest.mock('../../lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('../../lib/collection', () => ({
  getCopiesOfWorks: jest.fn(),
  getOwnedEditions: jest.fn().mockResolvedValue({ works: new Map(), isbns: new Map() }),
}));

const dune: Work = { key: 'OL1W', title: 'Dune', authors: ['Frank Herbert'], firstPublishYear: 1965, editionCount: 3, coverUrl: null };
const search = searchWorks as jest.Mock;

// The screen caches results by query for the whole session, so each test searches for something different.

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  jest.useFakeTimers();
  search.mockResolvedValue([dune]);
});
afterEach(() => jest.useRealTimers());

const input = () => screen.getByPlaceholderText('Title, author or ISBN');
const type = (text: string) => fireEvent.changeText(input(), text);
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe('search screen', () => {
  it('starts with a prompt', async () => {
    await render(<Search />);
    expect(screen.getByText('Search millions of books')).toBeOnTheScreen();
  });

  it('searches live for short queries, including numbers like "1989"', async () => {
    await render(<Search />);
    await type('1989');
    await wait(400);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('1989', expect.objectContaining({ limit: 5, prefix: true }));
    await type('it');
    await wait(400);
    expect(search).toHaveBeenLastCalledWith('it', expect.objectContaining({ limit: 5 }));
  });

  it('goes back to the start prompt when the box is cleared', async () => {
    await render(<Search />);
    await type('clearme');
    await wait(400);
    expect(screen.getByText('Dune')).toBeOnTheScreen();
    await type('');
    await wait(0);
    expect(screen.queryByText('Dune')).toBeNull();
    expect(screen.getByText('Search millions of books')).toBeOnTheScreen();
  });

  it('says "1 edition", not "1 editions"', async () => {
    search.mockResolvedValue([{ ...dune, editionCount: 1 }]);
    await render(<Search />);
    await type('oneedition');
    await wait(400);
    expect(screen.getByText('1965 · 1 edition')).toBeOnTheScreen();
  });

  it('marks works you already have', async () => {
    (getOwnedEditions as jest.Mock).mockResolvedValue({ works: new Map([['OL1W', 'library']]), isbns: new Map() });
    await render(<Search />);
    await type('ownedwork');
    await wait(400);
    expect(screen.getByTestId('owned-mark')).toHaveTextContent('In your library');
    (getOwnedEditions as jest.Mock).mockResolvedValue({ works: new Map(), isbns: new Map() });
  });

  it('does not search live on an empty box', async () => {
    await render(<Search />);
    await type('   ');
    await wait(1000);
    expect(search).not.toHaveBeenCalled();
  });

  it('waits until typing pauses before searching', async () => {
    await render(<Search />);
    await type('d');
    await wait(350);
    await type('du');
    await wait(350);
    await type('dun');
    await wait(350);
    expect(search).not.toHaveBeenCalled();
    await wait(50);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('dun', expect.anything());
  });

  it('searches live after a pause in typing, sending one request', async () => {
    await render(<Search />);
    await type('frank');
    await wait(100);
    await type('frank h');
    await wait(100);
    await type('frank herb');
    expect(search).not.toHaveBeenCalled();
    await wait(400);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('frank herb', expect.objectContaining({ limit: 5, prefix: true }));
    expect(await screen.findByText('Dune')).toBeOnTheScreen();
  });

  it('does not search live for a full ISBN, leaving it for Enter', async () => {
    await render(<Search />);
    await type('978-0-14-143951-8');
    await wait(1000);
    expect(search).not.toHaveBeenCalled();
  });

  it('opens the book directly when a full ISBN is submitted', async () => {
    await render(<Search />);
    await type('978-0-14-143951-8');
    await fireEvent(input(), 'submitEditing');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/book/[isbn]', params: { isbn: '9780141439518' } });
    expect(search).not.toHaveBeenCalled();
  });

  it('runs a full search on submit, cancelling the pending live one', async () => {
    await render(<Search />);
    await type('frank herbert');
    await fireEvent(input(), 'submitEditing');
    await wait(1000);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('frank herbert', expect.objectContaining({ limit: 30, prefix: false }));
  });

  it('ignores a blank submit', async () => {
    await render(<Search />);
    await type('   ');
    await fireEvent(input(), 'submitEditing');
    expect(search).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('reuses recent results instead of searching again', async () => {
    await render(<Search />);
    await type('ursula le guin');
    await wait(400);
    await type('ursula le gui');
    await wait(400);
    await type('ursula le guin');
    await wait(400);
    expect(search.mock.calls.map((c) => c[0])).toEqual(['ursula le guin', 'ursula le gui']);
  });

  it('shows a friendly error when Open Library cannot be reached', async () => {
    search.mockRejectedValue(new TypeError('Network request failed'));
    await render(<Search />);
    await type('network down');
    await fireEvent(input(), 'submitEditing');
    expect(await screen.findByText("Couldn't reach Open Library. Check your connection and try again.")).toBeOnTheScreen();
  });

  it('says when nothing matched', async () => {
    search.mockResolvedValue([]);
    await render(<Search />);
    await type('zzzzzzzzzz');
    await fireEvent(input(), 'submitEditing');
    expect(await screen.findByText('No books found')).toBeOnTheScreen();
  });

  it('opens a work’s editions when a result is tapped', async () => {
    await render(<Search />);
    await type('dune messiah');
    await fireEvent(input(), 'submitEditing');
    await fireEvent.press(await screen.findByText('Dune'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/work/[key]',
      params: { key: 'OL1W', title: 'Dune', authors: 'Frank Herbert' },
    });
  });

  it('clears the text and results after leaving the page', async () => {
    await render(<Search />);
    await type('children of dune');
    await fireEvent(input(), 'submitEditing');
    expect(await screen.findByText('Dune')).toBeOnTheScreen();
    await act(async () => leaveScreen());
    expect(input().props.value).toBe('');
    expect(screen.queryByText('Dune')).not.toBeOnTheScreen();
    expect(screen.getByText('Search millions of books')).toBeOnTheScreen();
  });

  it('keeps the search when a result is opened', async () => {
    await render(<Search />);
    await type('dune chronicles');
    await fireEvent(input(), 'submitEditing');
    await fireEvent.press(await screen.findByText('Dune'));
    await act(async () => leaveScreen());
    expect(input().props.value).toBe('dune chronicles');
    expect(screen.getByText('Dune')).toBeOnTheScreen();
  });
});

describe('search screen showing a series', () => {
  const seriesWorks = getSeriesWorks as jest.Mock;
  const copies = getCopiesOfWorks as jest.Mock;
  const hp = (key: string, title: string, position: string) => ({
    key, title, authors: ['J. K. Rowling'], firstPublishYear: 1997 + Number(position), editionCount: 10, coverUrl: null, position,
  });

  // Each test uses its own series, since the screen caches series for the session.
  it('lists the series in reading order, marking what the collector has and what to read next', async () => {
    mockParams = { series: 'Harry Potter', seriesKey: 'OL1L' };
    seriesWorks.mockResolvedValue([hp('W3', 'Azkaban', '3'), hp('W1', 'Stone', '1'), hp('W2', 'Chamber', '2')]);
    copies.mockResolvedValue([
      userBook({ id: 'c1', reading_status: 'read', books: book({ work_key: 'W1' }) }),
      userBook({ id: 'c3', shelf: 'wishlist', books: book({ work_key: 'W3' }) }),
    ]);
    await render(<Search />);
    expect(await screen.findByRole('header', { name: 'Harry Potter' })).toBeOnTheScreen();
    expect(seriesWorks).toHaveBeenCalledWith('OL1L', expect.anything());
    expect(copies).toHaveBeenCalledWith('user-alice', ['W1', 'W2', 'W3']);
    const titles = screen.getAllByText(/^(Stone|Chamber|Azkaban)$/).map((t) => t.props.children);
    expect(titles).toEqual(['Stone', 'Chamber', 'Azkaban']);
    expect(await screen.findByText('3 books · 1 on your shelves · 1 read')).toBeOnTheScreen();
    expect(screen.getByText('Up next')).toBeOnTheScreen();
    expect(screen.getByText('On your wishlist')).toBeOnTheScreen();
    expect(screen.getByText('Book 2 · 1999')).toBeOnTheScreen();
  });

  it('opens a book the collector owns straight to its details, and others to their editions', async () => {
    mockParams = { series: 'Discworld', seriesKey: 'OL2L' };
    seriesWorks.mockResolvedValue([hp('D1', 'Colour of Magic', '1'), hp('D2', 'Light Fantastic', '2')]);
    copies.mockResolvedValue([userBook({ id: 'mine', books: book({ work_key: 'D1' }) })]);
    await render(<Search />);
    await fireEvent.press(await screen.findByText('Colour of Magic'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shelf/[id]', params: { id: 'mine' } });
    await fireEvent.press(screen.getByText('Light Fantastic'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/work/[key]',
      params: { key: 'D2', title: 'Light Fantastic', authors: 'J. K. Rowling' },
    });
  });

  it('does not run a normal search over the series, and a short word typed starts one', async () => {
    mockParams = { series: 'Dune Chronicles', seriesKey: 'OL4L' };
    seriesWorks.mockResolvedValue([hp('F1', 'Dune', '1')]);
    copies.mockResolvedValue([]);
    await render(<Search />);
    expect(await screen.findByRole('header', { name: 'Dune Chronicles' })).toBeOnTheScreen();
    await wait(1000);
    expect(search).not.toHaveBeenCalled();
    await type('ox');
    expect(mockSetParams).toHaveBeenLastCalledWith({ series: undefined, seriesKey: undefined });
    await wait(400);
    expect(search).toHaveBeenCalledWith('ox', expect.objectContaining({ limit: 5 }));
  });

  it('needs a linked series to show one', async () => {
    mockParams = { series: 'Wheel of Time' };
    await render(<Search />);
    expect(screen.getByText('Search millions of books')).toBeOnTheScreen();
    expect(seriesWorks).not.toHaveBeenCalled();
  });

  it('goes back to a normal search when cleared, when typing, and when leaving', async () => {
    mockParams = { series: 'Earthsea', seriesKey: 'OL3L' };
    seriesWorks.mockResolvedValue([hp('E1', 'Wizard', '1')]);
    copies.mockResolvedValue([]);
    await render(<Search />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Clear series' }));
    expect(mockSetParams).toHaveBeenLastCalledWith({ series: undefined, seriesKey: undefined });
    mockSetParams.mockClear();
    await type('dune');
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    mockSetParams.mockClear();
    await act(async () => leaveScreen());
    expect(mockSetParams).toHaveBeenCalled();
  });
});
