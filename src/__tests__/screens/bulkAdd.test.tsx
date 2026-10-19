import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import BulkAddScreen from '../../app/bulk-add';
import { lookupIsbn } from '../../lib/bookApi';
import { createPool, isCompleteScan, parseScan, SCAN_SETTLE_MS } from '../../lib/bulkAdd';
import { addToShelf, getUserBookByIsbn } from '../../lib/collection';
import { edition, userBook } from '../../testing/fixtures';

jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('../../lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useNavigation: () => ({ setOptions: jest.fn(), canGoBack: () => true, goBack: jest.fn() }) }));
jest.mock('../../lib/bookApi', () => ({ ...jest.requireActual('../../lib/bookApi'), lookupIsbn: jest.fn() }));
jest.mock('../../lib/collection', () => ({
  addToShelf: jest.fn().mockResolvedValue(undefined),
  getUserBookByIsbn: jest.fn().mockResolvedValue(null),
}));

let mockAuth: { session: { user: { id: string } } | null; loading: boolean };

const PRIDE = '9780141439518';
const EMMA = '9780141439587';
const BOOKS: Record<string, string> = { [PRIDE]: 'Pride and Prejudice', [EMMA]: 'Emma' };

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { session: { user: { id: 'alice' } }, loading: false };
  (lookupIsbn as jest.Mock).mockImplementation(async (isbn: string) =>
    BOOKS[isbn] ? edition({ isbn13: isbn, title: BOOKS[isbn] }) : null,
  );
  (getUserBookByIsbn as jest.Mock).mockResolvedValue(null);
});

const box = () => screen.getByLabelText('Scan or type an ISBN');

/** What a keyboard-style barcode scanner does: types the digits, then presses Enter. */
async function scanWithEnter(code: string) {
  await fireEvent.changeText(box(), code);
  await fireEvent(box(), 'submitEditing');
}

describe('parseScan', () => {
  it('reads ISBN-13s, ISBN-10s and hyphenated ISBNs', () => {
    expect(parseScan('978-0-14-143951-8')).toEqual({ isbns: [PRIDE], invalid: [] });
    expect(parseScan('0141439513')).toEqual({ isbns: [PRIDE], invalid: [] });
  });

  it('splits several ISBNs pasted or scanned together', () => {
    expect(parseScan(`${PRIDE}\n${EMMA}, 12345`)).toEqual({ isbns: [PRIDE, EMMA], invalid: ['12345'] });
  });

  it('drops the price add-on some book barcodes carry', () => {
    expect(parseScan(`${PRIDE}51299`).isbns).toEqual([PRIDE]);
    expect(parseScan(`${PRIDE}12`).isbns).toEqual([PRIDE]);
  });

  it('knows when the box holds a whole ISBN-13', () => {
    expect(isCompleteScan(PRIDE)).toBe(true);
    expect(isCompleteScan(`${PRIDE}51299`)).toBe(true);
    expect(isCompleteScan('978014143951')).toBe(false);
    expect(isCompleteScan('0141439513')).toBe(false);
    expect(isCompleteScan(`${PRIDE} hello`)).toBe(false);
  });
});

describe('createPool', () => {
  it('runs only a few tasks at once, in order, and skips dropped ones', async () => {
    const pool = createPool(2);
    const started: string[] = [];
    const finish: Record<string, () => void> = {};
    const task = (key: string) => () =>
      new Promise<void>((resolve) => {
        started.push(key);
        finish[key] = resolve;
      });
    ['a', 'b', 'c', 'd'].forEach((k) => pool.run(k, task(k)));
    expect(started).toEqual(['a', 'b']);
    pool.drop('c');
    await act(async () => finish.a());
    expect(started).toEqual(['a', 'b', 'd']);
  });
});

describe('bulk add screen', () => {
  it('asks to sign in first', async () => {
    mockAuth = { session: null, loading: false };
    await render(<BulkAddScreen />);
    expect(screen.getByText('Sign in to see bulk add')).toBeOnTheScreen();
  });

  it('queues each scan, clears the box for the next one and adds them all at once', async () => {
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    expect(box().props.value).toBe('');
    await scanWithEnter(EMMA);
    expect(await screen.findByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(await screen.findByText('Emma')).toBeOnTheScreen();
    expect(addToShelf).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Add 2 books to your library'));
    await waitFor(() => expect(addToShelf).toHaveBeenCalledTimes(2));
    // In the order they were scanned.
    expect((addToShelf as jest.Mock).mock.calls.map((c) => [c[1].title, c[2]])).toEqual([
      ['Pride and Prejudice', 'library'],
      ['Emma', 'library'],
    ]);
    expect(await screen.findByText('Added 2 books to your library.')).toBeOnTheScreen();
    expect(screen.getAllByText('Added to your library')).toHaveLength(2);
  });

  it('takes a scan without Enter once the ISBN is complete', async () => {
    jest.useFakeTimers();
    try {
      await render(<BulkAddScreen />);
      await fireEvent.changeText(box(), PRIDE);
      await act(async () => jest.advanceTimersByTime(SCAN_SETTLE_MS));
      expect(box().props.value).toBe('');
      expect(lookupIsbn).toHaveBeenCalledWith(PRIDE);
    } finally {
      jest.useRealTimers();
    }
  });

  it('adds to the wishlist when picked', async () => {
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    await screen.findByText('Ready to add');
    await fireEvent.press(screen.getByText('Wishlist'));
    await fireEvent.press(screen.getByText('Add 1 book to your wishlist'));
    await waitFor(() => expect(addToShelf).toHaveBeenCalledWith('alice', expect.objectContaining({ isbn13: PRIDE }), 'wishlist'));
  });

  it('skips books already in the collection, duplicates and books it cannot find', async () => {
    (getUserBookByIsbn as jest.Mock).mockImplementation(async (_u: string, isbn: string) =>
      isbn === EMMA ? userBook({ shelf: 'wishlist' }) : null,
    );
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    await scanWithEnter(EMMA);
    await scanWithEnter('9780000000002');
    expect(await screen.findByText('Already on your wishlist')).toBeOnTheScreen();
    expect(await screen.findByText('No book found for this ISBN')).toBeOnTheScreen();
    await screen.findByText('Ready to add');

    await scanWithEnter(PRIDE);
    expect(screen.getByText('Pride and Prejudice is already in the list.')).toBeOnTheScreen();
    expect(screen.getAllByTestId(`scanned-${PRIDE}`)).toHaveLength(1);

    await fireEvent.press(screen.getByText('Add 1 book to your library'));
    await waitFor(() => expect(addToShelf).toHaveBeenCalledTimes(1));
    expect((addToShelf as jest.Mock).mock.calls[0][1].title).toBe('Pride and Prejudice');
  });

  it('says when a scan is not a book ISBN', async () => {
    await render(<BulkAddScreen />);
    await scanWithEnter('012345678905');
    expect(screen.getByText(/isn't a book ISBN/)).toBeOnTheScreen();
    expect(lookupIsbn).not.toHaveBeenCalled();
  });

  it('removes a book from the list', async () => {
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    await screen.findByText('Pride and Prejudice');
    await fireEvent.press(screen.getByLabelText('Remove Pride and Prejudice from the list'));
    expect(screen.queryByText('Pride and Prejudice')).toBeNull();
    expect(screen.getByText('Add books')).toBeOnTheScreen();
  });

  it('lets a failed lookup be retried', async () => {
    (lookupIsbn as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    expect(await screen.findByText("Couldn't look this up")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retry'));
    expect(await screen.findByText('Ready to add')).toBeOnTheScreen();
  });

  it('keeps a book whose save failed so it can be tried again', async () => {
    (addToShelf as jest.Mock).mockRejectedValueOnce(new Error('Network down'));
    await render(<BulkAddScreen />);
    await scanWithEnter(PRIDE);
    await screen.findByText('Ready to add');
    await fireEvent.press(screen.getByText('Add 1 book to your library'));
    expect(await screen.findByText("Couldn't add: Network down")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retry'));
    await fireEvent.press(screen.getByText('Add 1 book to your library'));
    expect(await screen.findByText('Added to your library')).toBeOnTheScreen();
  });
});
