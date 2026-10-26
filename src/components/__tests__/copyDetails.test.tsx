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
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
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

  it('names whose copy or wishlist it is', async () => {
    await render(<CopyDetails item={userBook()} ownerName={null} editable onChanged={onChanged} />);
    expect(screen.getByRole('header', { name: 'Your copy' })).toBeOnTheScreen();
    await render(<CopyDetails item={userBook({ shelf: 'wishlist' })} ownerName="Bea" editable={false} onChanged={onChanged} />);
    expect(screen.getByRole('header', { name: 'On Bea’s wishlist' })).toBeOnTheScreen();
    await render(<CopyDetails item={userBook({ user_id: 'bea' })} ownerName={null} editable={false} onChanged={onChanged} />);
    expect(screen.getByRole('header', { name: 'A friend’s copy' })).toBeOnTheScreen();
  });

  it('stacks everything in one column on phones', async () => {
    await render(<CopyDetails item={userBook({ notes: 'Signed copy' })} ownerName={null} editable onChanged={onChanged} />);
    expect(screen.queryByTestId('book-spread')).toBeNull();
    expect(screen.getByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.getByText('Reading status')).toBeOnTheScreen();
    expect(screen.getByTestId('cloth-band')).toBeOnTheScreen();
    expect(screen.getByText('About this edition')).toBeOnTheScreen();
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
    expect(within(left).getByText('About this edition')).toBeOnTheScreen();
    expect(within(left).getByText(/Penguin Classics/)).toBeOnTheScreen();
    expect(within(right).getByRole('header', { name: 'Bea’s copy' })).toBeOnTheScreen();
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
    expect(screen.queryByRole('link', { name: /series/ })).toBeNull();
  });

  it('moves the stars at once, before the save comes back', async () => {
    let finish: () => void = () => {};
    const onSlowChange = () => new Promise<void>((resolve) => (finish = resolve));
    await render(<CopyDetails item={userBook({ rating: null })} ownerName={null} editable onChanged={onSlowChange} />);
    await fireEvent.press(screen.getByRole('radio', { name: '3 stars' }));
    expect(screen.getByLabelText('Rated 3 of 5')).toBeOnTheScreen();
    finish();
  });

  it('puts the rating back and says so when the save fails', async () => {
    // The first read is the tag suggestions; the save after it fails.
    mock.respond('user_books', { data: [] });
    mock.respond('user_books', { data: null, error: { code: '42501', message: 'row-level security' } });
    await render(<CopyDetails item={userBook({ rating: 2 })} ownerName={null} editable onChanged={onChanged} />);
    await fireEvent.press(screen.getByRole('radio', { name: '5 stars' }));
    expect(await screen.findByText('Couldn’t save. You’re not allowed to do that.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Rated 2 of 5')).toBeOnTheScreen();
  });

  it('removes the book from the bottom of the details, after asking', async () => {
    const onRemoved = jest.fn();
    await render(<CopyDetails item={userBook({ id: 'copy-3' })} ownerName={null} editable onChanged={onChanged} onRemoved={onRemoved} />);
    expect(screen.getByText('See this edition')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Remove from library'));
    await fireEvent.press(await screen.findByText('Remove'));
    const del = mock.queries('user_books').find((q) => q.calls.some((c) => c[0] === 'delete'));
    expect(mock.arg(del, 'eq', 1)).toBe('copy-3');
    expect(onRemoved).toHaveBeenCalled();
  });

  it("lets you add a friend's book to your own wishlist", async () => {
    mock.respond('user_books', { data: null });
    await render(<CopyDetails item={userBook({ user_id: 'bea' })} ownerName="Bea" editable={false} onChanged={onChanged} />);
    await fireEvent.press(await screen.findByText('Add to my wishlist'));
    expect(await screen.findByText('On your wishlist')).toBeOnTheScreen();
    const upsert = mock.queries('user_books').find((q) => q.calls.some((c) => c[0] === 'upsert'));
    expect(mock.arg(upsert, 'upsert')).toMatchObject({ user_id: 'me', shelf: 'wishlist' });
  });

  it("says when a friend's book is already in your library", async () => {
    mock.respond('user_books', { data: userBook({ user_id: 'me', shelf: 'library' }) });
    await render(<CopyDetails item={userBook({ user_id: 'bea' })} ownerName="Bea" editable={false} onChanged={onChanged} />);
    expect(await screen.findByText('In your library')).toBeOnTheScreen();
    expect(screen.queryByText('Add to my wishlist')).toBeNull();
  });
});
