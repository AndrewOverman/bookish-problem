import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Search from '../../app/(tabs)/search';
import { searchWorks } from '../../lib/bookApi';
import type { Work } from '../../lib/types';

// Runs the screen's focus effect on mount; leaveScreen() runs its cleanup, as navigating away does.
let leaveScreen = () => {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn() },
    useNavigation: () => ({ setOptions: jest.fn() }),
    useFocusEffect: (effect: () => (() => void) | void) =>
      useEffect(() => {
        const cleanup = effect();
        leaveScreen = () => cleanup?.();
        return cleanup;
      }, [effect]),
  };
});
jest.mock('../../lib/bookApi', () => ({ ...jest.requireActual('../../lib/bookApi'), searchWorks: jest.fn() }));

const dune: Work = { key: 'OL1W', title: 'Dune', authors: ['Frank Herbert'], firstPublishYear: 1965, editionCount: 3, coverUrl: null };
const search = searchWorks as jest.Mock;

// The screen caches results by query for the whole session, so each test searches for something different.

beforeEach(() => {
  jest.clearAllMocks();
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
