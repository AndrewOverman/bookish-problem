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
  seriesOf.mockResolvedValue(null);
});

const onChanged = () => Promise.resolve();

describe('CopyDetails', () => {
  it('stacks everything in one column on phones', async () => {
    await render(<CopyDetails item={userBook({ notes: 'Signed copy' })} ownerName={null} editable onChanged={onChanged} />);
    expect(screen.queryByTestId('book-spread')).toBeNull();
    expect(screen.getByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.getByText('Reading status')).toBeOnTheScreen();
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
      params: { series: 'Harry Potter', seriesKey: 'OL1L', author: 'J. K. Rowling' },
    });
  });

  it('shows no series line for a book that isn’t in one', async () => {
    const item = userBook({ books: { ...userBook().books, work_key: 'OL999W', open_library_key: 'OL999M' } });
    await render(<CopyDetails item={item} ownerName={null} editable onChanged={onChanged} />);
    await screen.findByText('Reading status');
    expect(seriesOf).toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
