import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { getBookSeries } from '../../lib/bookApi';

import { userBook } from '../../testing/fixtures';
import { createSupabaseMock } from '../../testing/supabaseMock';
import { CopyDetails } from '../bookshelf/CopyDetails';

const mock = createSupabaseMock();
jest.mock('../../lib/supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('../../lib/bookApi', () => ({ getBookSeries: jest.fn() }));
const seriesOf = getBookSeries as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mock.reset();
  seriesOf.mockResolvedValue(null);
});

const onChanged = () => Promise.resolve();

describe('CopyDetails', () => {
  it('tells screen readers which status and rating are chosen', async () => {
    await render(<CopyDetails item={userBook({ reading_status: 'reading', rating: 4 })} ownerName={null} editable onChanged={onChanged} />);
    expect(screen.getByRole('radio', { name: 'Reading' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Want to read' })).not.toBeChecked();
    expect(screen.getByLabelText('Rated 4 of 5')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked();
  });

  it("reads a friend's rating out as one label", async () => {
    await render(<CopyDetails item={userBook({ rating: 3 })} ownerName="Bea" editable={false} onChanged={onChanged} />);
    expect(screen.getByLabelText('Rated 3 of 5')).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('stacks everything in one column on phones', async () => {
    await render(<CopyDetails item={userBook({ notes: 'Signed copy' })} ownerName={null} editable onChanged={onChanged} />);
    expect(screen.queryByTestId('book-spread')).toBeNull();
    expect(screen.getByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.getByText('Reading status')).toBeOnTheScreen();
  });

  it('saves typed notes when the book is closed without leaving the box', async () => {
    const view = await render(<CopyDetails item={userBook({ id: 'copy-9', notes: null })} ownerName={null} editable onChanged={onChanged} />);
    await fireEvent.changeText(screen.getByPlaceholderText(/Where you got it/), 'Signed by the author');
    await view.unmount();
    const update = mock.queries('user_books').find((q) => q.calls.some((c) => c[0] === 'update'));
    expect(mock.arg(update, 'update')).toEqual({ notes: 'Signed by the author' });
    expect(mock.arg(update, 'eq', 1)).toBe('copy-9');
  });

  it('does not save notes on the way out when nothing changed', async () => {
    const view = await render(<CopyDetails item={userBook({ notes: 'Old' })} ownerName={null} editable onChanged={onChanged} />);
    await view.unmount();
    expect(mock.queries('user_books').some((q) => q.calls.some((c) => c[0] === 'update'))).toBe(false);
  });

  it('opens as a two-page book on wide screens: title page left, your copy right', async () => {
    await render(
      <CopyDetails item={userBook({ notes: 'Signed copy' })} ownerName="Bea" editable={false} onChanged={onChanged} layout="spread" />,
    );
    const spread = screen.getByTestId('book-spread');
    expect(spread).toBeOnTheScreen();
    const [left, right] = screen.getAllByTestId(/^book-page-/);
    expect(within(left).getByRole('header', { name: 'Pride and Prejudice' })).toBeOnTheScreen();
    expect(within(left).getByText('Bea’s copy')).toBeOnTheScreen();
    expect(within(left).getByText(/Penguin Classics/)).toBeOnTheScreen();
    expect(within(right).getByText('Reading status')).toBeOnTheScreen();
    expect(within(right).getByText('Signed copy')).toBeOnTheScreen();
    expect(within(right).queryByText('Pride and Prejudice')).toBeNull();
  });

  it('links to the rest of the series, in one tap from the book', async () => {
    seriesOf.mockResolvedValue({ name: 'Harry Potter', position: '3', key: 'OL1L' });
    const item = userBook({ books: { ...userBook().books, work_key: 'OL82563W', open_library_key: 'OL7M', authors: ['J. K. Rowling'] } });
    await render(<CopyDetails item={item} ownerName={null} editable onChanged={onChanged} layout="spread" />);
    const link = await screen.findByRole('link', { name: 'See every book in the Harry Potter series' });
    expect(within(link).getByText(/Book 3/)).toBeOnTheScreen();
    await fireEvent.press(link);
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/search',
      params: { series: 'Harry Potter', seriesKey: 'OL1L' },
    });
  });

  it('hides the series pill when Open Library doesn’t link the book to a series', async () => {
    const item = userBook({ books: { ...userBook().books, work_key: 'OL999W', open_library_key: 'OL999M' } });
    await render(<CopyDetails item={item} ownerName={null} editable onChanged={onChanged} />);
    await screen.findByText('Reading status');
    expect(seriesOf).toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
