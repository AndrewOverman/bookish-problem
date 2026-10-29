import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { listFriendships } from '../../lib/friends';
import { getLoan, getLoanHistory, lendBook, returnBook } from '../../lib/loans';
import { book, userBook } from '../../testing/fixtures';
import { CoverFace, SpineFace } from '../bookshelf/BookFaces';
import { Bookshelf } from '../bookshelf/Bookshelf';
import { CopyDetails } from '../bookshelf/CopyDetails';

jest.mock('../../lib/collection', () => ({
  getMyTags: jest.fn().mockResolvedValue([]),
  getCustomStatuses: jest.fn().mockResolvedValue([]),
  setReadingStatus: jest.fn().mockResolvedValue(undefined),
  setCustomStatus: jest.fn().mockResolvedValue(undefined),
  updateUserBook: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../lib/loans', () => ({
  MAX_BORROWER_LENGTH: 60,
  getLoan: jest.fn(),
  lendBook: jest.fn().mockResolvedValue(undefined),
  returnBook: jest.fn().mockResolvedValue(undefined),
  getLoanHistory: jest.fn(),
}));
jest.mock('../../lib/friends', () => ({ listFriendships: jest.fn() }));
jest.mock('../../lib/friendCopies', () => ({ getFriendCopies: jest.fn().mockResolvedValue([]) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const friend = (name: string, status: 'accepted' | 'pending' = 'accepted') => ({
  id: `f-${name}`,
  status,
  incoming: false,
  friend: { id: `u-${name}`, username: name.toLowerCase(), display_name: name, avatar_url: null },
});

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

beforeEach(() => {
  jest.clearAllMocks();
  (getLoan as jest.Mock).mockResolvedValue({ user_book_id: 'copy-1', borrower: 'Sam', lent_on: '2026-10-01' });
  (listFriendships as jest.Mock).mockResolvedValue([friend('Bob'), friend('Carol', 'pending'), friend('Bea')]);
  (getLoanHistory as jest.Mock).mockResolvedValue([]);
});

/** Your own loans live on their own tab. */
const openLoans = () => fireEvent.press(screen.getByRole('tab', { name: 'Loans' }));

describe('loan badge', () => {
  it.each([
    ['cover', CoverFace, 120],
    ['list thumbnail', CoverFace, 44],
    ['spine', SpineFace, 30],
  ])('marks a %s that is on loan, next to the checkmark when both apply', async (_what, Face, width) => {
    await render(<Face book={book()} width={width} height={180} onLoan />);
    expect(screen.getByTestId('loan-badge')).toBeOnTheScreen();
    expect(screen.queryByTestId('finished-badge')).toBeNull();
    await render(<Face book={book()} width={width} height={180} onLoan finished />);
    expect(screen.getByTestId('loan-badge')).toBeOnTheScreen();
    expect(screen.getByTestId('finished-badge')).toBeOnTheScreen();
    await render(<Face book={book()} width={width} height={180} />);
    expect(screen.queryByTestId('loan-badge')).toBeNull();
  });

  it('marks books on loan in the list view and says so to screen readers', async () => {
    const items = [
      userBook({ id: 'out', on_loan: true }),
      userBook({ id: 'home', books: book({ id: 'book-2', title: 'Emma' }) }),
    ];
    await render(<Bookshelf items={items} loading={false} onRefresh={() => {}} emptyText="Empty" display="list" />);
    expect(screen.getAllByTestId('loan-badge')).toHaveLength(1);
    expect(screen.getByLabelText(/Pride and Prejudice, Jane Austen, Want to read, On loan$/)).toBeOnTheScreen();
  });
});

describe('loan section on book details', () => {
  it('lends a book to a friend, dated today by default', async () => {
    const onChanged = jest.fn().mockResolvedValue(undefined);
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={onChanged} />);
    await openLoans();
    await fireEvent.press(screen.getByText('Lend this book'));
    expect(screen.getByLabelText('Lent on').props.value).toBe(localToday());
    // Accepted friends are offered as names; pending ones aren't.
    await screen.findByText('Bob');
    expect(screen.queryByText('Carol')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Lent to'), 'b');
    await fireEvent.press(screen.getByText('Bea'));
    await fireEvent.press(screen.getByText('Lend'));
    expect(lendBook).toHaveBeenCalledWith('copy-1', { borrower: 'Bea', lent_on: localToday() }, false);
    expect(onChanged).toHaveBeenCalled();
  });

  it('takes any name, and checks the date', async () => {
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={async () => {}} />);
    await openLoans();
    await fireEvent.press(screen.getByText('Lend this book'));
    await fireEvent.changeText(screen.getByLabelText('Lent to'), '  Grandma  ');
    await fireEvent.changeText(screen.getByLabelText('Lent on'), '2999-01-01');
    expect(screen.getByText('Use a past date like 2024-06-30')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Lend'));
    expect(lendBook).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Lent on'), '2026-09-15');
    await fireEvent.press(screen.getByText('Lend'));
    expect(lendBook).toHaveBeenCalledWith('copy-1', { borrower: 'Grandma', lent_on: '2026-09-15' }, false);
  });

  it('shows who has it and since when, and marks it returned', async () => {
    const onChanged = jest.fn().mockResolvedValue(undefined);
    await render(<CopyDetails item={userBook({ on_loan: true })} ownerName={null} editable onChanged={onChanged} />);
    await openLoans();
    expect(await screen.findByText('Sam')).toBeOnTheScreen();
    expect(screen.getByText(/since 2026-10-01/)).toBeOnTheScreen();
    expect(screen.getByTestId('loan-badge')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Mark returned'));
    expect(returnBook).toHaveBeenCalledWith('copy-1');
    expect(onChanged).toHaveBeenCalled();
  });

  it('edits the current loan', async () => {
    await render(<CopyDetails item={userBook({ on_loan: true })} ownerName={null} editable onChanged={async () => {}} />);
    await openLoans();
    await screen.findByText('Sam');
    await fireEvent.press(screen.getByText('Edit'));
    expect(screen.getByLabelText('Lent to').props.value).toBe('Sam');
    await fireEvent.changeText(screen.getByLabelText('Lent to'), 'Sam Lee');
    await fireEvent.press(screen.getByText('Save'));
    expect(lendBook).toHaveBeenCalledWith('copy-1', { borrower: 'Sam Lee', lent_on: '2026-10-01' }, true);
  });

  it('only tells friends that the book is out, never who has it', async () => {
    await render(<CopyDetails item={userBook({ on_loan: true })} ownerName="Alice" editable={false} onChanged={async () => {}} />);
    expect(screen.getByText('On loan')).toBeOnTheScreen();
    expect(screen.queryByText('Mark returned')).toBeNull();
    expect(getLoan).not.toHaveBeenCalled();
    await render(<CopyDetails item={userBook()} ownerName="Alice" editable={false} onChanged={async () => {}} />);
    expect(screen.queryByTestId('loan-section')).toBeNull();
  });

  it('is not offered for wishlist books', async () => {
    await render(<CopyDetails item={userBook({ shelf: 'wishlist' })} ownerName={null} editable onChanged={async () => {}} />);
    expect(screen.queryByRole('tab', { name: 'Loans' })).toBeNull();
    expect(screen.queryByText('Lend this book')).toBeNull();
  });

  it('lists past loans, most recent first, under the current one', async () => {
    (getLoanHistory as jest.Mock).mockResolvedValue([
      { id: 'h2', borrower: 'Bea', lent_on: '2026-08-01', returned_on: '2026-09-01' },
      { id: 'h1', borrower: 'Grandma', lent_on: '2026-03-01', returned_on: '2026-04-10' },
    ]);
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={async () => {}} />);
    await openLoans();
    expect(await screen.findByText('Past loans')).toBeOnTheScreen();
    expect(screen.getByText('Bea')).toBeOnTheScreen();
    expect(screen.getByText('Lent 2026-08-01, back 2026-09-01')).toBeOnTheScreen();
    expect(screen.getByText('Grandma')).toBeOnTheScreen();
    expect(getLoanHistory).toHaveBeenCalledWith('copy-1');
  });

  it('says when a book has never been lent, and hides the history if it can’t be read', async () => {
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={async () => {}} />);
    await openLoans();
    expect(await screen.findByText(/No past loans yet/)).toBeOnTheScreen();
    (getLoanHistory as jest.Mock).mockRejectedValue(new Error('relation does not exist'));
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={async () => {}} />);
    await openLoans();
    await waitFor(() => expect(getLoanHistory).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Past loans')).toBeNull();
    expect(screen.getByText('Lend this book')).toBeOnTheScreen();
  });

  it('shows the lending controls in the two-page book on wide screens', async () => {
    await render(<CopyDetails item={userBook({ on_loan: true })} ownerName={null} editable onChanged={async () => {}} layout="spread" />);
    await openLoans();
    expect(await screen.findByText('Sam')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText('Mark returned')).toBeOnTheScreen());
  });
});
