import { render, screen, within } from '@testing-library/react-native';

import { userBook } from '../../testing/fixtures';
import { createSupabaseMock } from '../../testing/supabaseMock';
import { CopyDetails } from '../bookshelf/CopyDetails';

const mock = createSupabaseMock();
jest.mock('../../lib/supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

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
});
