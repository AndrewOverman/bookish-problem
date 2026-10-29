import { fireEvent, render, screen } from '@testing-library/react-native';

import { setReadingStatus } from '../../lib/collection';
import { isFinished } from '../../lib/statuses';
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
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const lentOut = { id: 'status-lent', label: 'Lent out' };

describe('finished books', () => {
  it('counts library copies marked Finished, even when they also carry a status of your own', () => {
    expect(isFinished(userBook({ reading_status: 'read' }))).toBe(true);
    expect(isFinished(userBook({ reading_status: 'read', custom_status_id: lentOut.id, custom_status: lentOut }))).toBe(true);
    expect(isFinished(userBook({ reading_status: 'reading' }))).toBe(false);
    expect(isFinished(userBook({ reading_status: 'read', shelf: 'wishlist' }))).toBe(false);
  });

  it.each([
    ['cover', CoverFace, 120],
    ['list thumbnail', CoverFace, 44],
    ['spine', SpineFace, 30],
  ])('puts a checkmark on a finished %s only', async (_what, Face, width) => {
    await render(<Face book={book()} width={width} height={180} finished />);
    expect(screen.getByTestId('finished-badge')).toBeOnTheScreen();
    await render(<Face book={book()} width={width} height={180} />);
    expect(screen.queryByTestId('finished-badge')).toBeNull();
  });

  it('marks finished books in the list view', async () => {
    const items = [
      userBook({ id: 'done', reading_status: 'read' }),
      userBook({ id: 'next', reading_status: 'want_to_read', books: book({ id: 'book-2', title: 'Emma' }) }),
    ];
    await render(<Bookshelf items={items} loading={false} onRefresh={() => {}} emptyText="Empty" display="list" />);
    expect(screen.getAllByTestId('finished-badge')).toHaveLength(1);
    expect(screen.getByLabelText(/Pride and Prejudice, Jane Austen, Finished$/)).toBeOnTheScreen();
  });

  it('finishes a book with one tap on its details', async () => {
    const item = userBook({ id: 'copy-1', reading_status: 'reading' });
    await render(<CopyDetails item={item} ownerName={null} editable onChanged={async () => {}} />);
    await fireEvent.press(screen.getByText('Mark as finished'));
    expect(setReadingStatus).toHaveBeenCalledWith(item, 'read');
  });

  it('offers the finish button only while you are reading the book', async () => {
    await render(<CopyDetails item={userBook({ reading_status: 'want_to_read' })} ownerName={null} editable onChanged={async () => {}} />);
    expect(screen.queryByText('Mark as finished')).toBeNull();
  });

  it('offers no finish button once a book is finished, or on a friend’s copy', async () => {
    await render(<CopyDetails item={userBook({ reading_status: 'read' })} ownerName={null} editable onChanged={async () => {}} />);
    expect(screen.queryByText('Mark as finished')).toBeNull();
    expect(screen.getByTestId('finished-badge')).toBeOnTheScreen();
    await render(<CopyDetails item={userBook({ reading_status: 'reading' })} ownerName="Sam" editable={false} onChanged={async () => {}} />);
    expect(screen.queryByText('Mark as finished')).toBeNull();
  });

  it('shows the finish button and checkmark in the two-page book on wide screens', async () => {
    const item = userBook({ id: 'copy-2', reading_status: 'reading' });
    await render(<CopyDetails item={item} ownerName={null} editable onChanged={async () => {}} layout="spread" />);
    await fireEvent.press(screen.getByText('Mark as finished'));
    expect(setReadingStatus).toHaveBeenCalledWith(item, 'read');
    await render(<CopyDetails item={userBook({ reading_status: 'read' })} ownerName={null} editable onChanged={async () => {}} layout="spread" />);
    expect(screen.getByTestId('finished-badge')).toBeOnTheScreen();
  });
});
