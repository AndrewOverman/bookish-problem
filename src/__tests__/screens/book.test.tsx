import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import BookScreen from '../../app/book/[isbn]';
import { lookupIsbn } from '../../lib/bookApi';
import { addToShelf, getCatalogBook, getMyCatalogBook, getUserBookByIsbn, removeUserBook, setReadingStatus, updateUserBook } from '../../lib/collection';
import { edition, userBook } from '../../testing/fixtures';

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(),
  router: { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useNavigation: () => ({ setOptions: jest.fn(), canGoBack: () => true, goBack: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('../../lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('../../lib/bookApi', () => ({ ...jest.requireActual('../../lib/bookApi'), lookupIsbn: jest.fn() }));
jest.mock('../../lib/collection', () => ({
  addToShelf: jest.fn().mockResolvedValue(undefined),
  getCatalogBook: jest.fn().mockResolvedValue(null),
  getMyCatalogBook: jest.fn().mockResolvedValue(null),
  getCustomStatuses: jest.fn().mockResolvedValue([]),
  getUserBookByIsbn: jest.fn().mockResolvedValue(null),
  removeUserBook: jest.fn().mockResolvedValue(undefined),
  setReadingStatus: jest.fn().mockResolvedValue(undefined),
  updateUserBook: jest.fn().mockResolvedValue(undefined),
}));

let mockAuth: { session: { user: { id: string } } | null; loading: boolean };
const params = (p: Record<string, string>) => (useLocalSearchParams as jest.Mock).mockReturnValue(p);

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { session: { user: { id: 'alice' } }, loading: false };
  (getUserBookByIsbn as jest.Mock).mockResolvedValue(null);
  (getCatalogBook as jest.Mock).mockResolvedValue(null);
  (getMyCatalogBook as jest.Mock).mockResolvedValue(null);
});

describe('book screen', () => {
  it('looks the ISBN up and shows the edition', async () => {
    params({ isbn: '9780141439518' });
    (lookupIsbn as jest.Mock).mockResolvedValue(edition({ edition_name: 'Clothbound Classics' }));
    await render(<BookScreen />);
    expect(await screen.findByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.getByText('Jane Austen')).toBeOnTheScreen();
    expect(screen.getByText('Clothbound Classics')).toBeOnTheScreen();
    expect(lookupIsbn).toHaveBeenCalledWith('9780141439518');
  });

  it('opens a book the user added before without asking Open Library', async () => {
    params({ isbn: '9780141439518' });
    (getMyCatalogBook as jest.Mock).mockResolvedValue({ ...edition({ title: 'Typed In By Hand' }), id: 'b1' });
    await render(<BookScreen />);
    expect(await screen.findByText('Typed In By Hand')).toBeOnTheScreen();
    expect(getMyCatalogBook).toHaveBeenCalledWith('alice', '9780141439518');
    expect(lookupIsbn).not.toHaveBeenCalled();
  });

  it("prefers Open Library over someone else's edition of the same ISBN", async () => {
    params({ isbn: '9780141439518' });
    (getCatalogBook as jest.Mock).mockResolvedValue({ ...edition({ title: 'Spam Title' }), id: 'b9' });
    (lookupIsbn as jest.Mock).mockResolvedValue(edition());
    await render(<BookScreen />);
    expect(await screen.findByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.queryByText('Spam Title')).toBeNull();
  });

  it("shows a friend's typed-in book that Open Library doesn't know", async () => {
    params({ isbn: '9780141439518' });
    (lookupIsbn as jest.Mock).mockResolvedValue(null);
    (getCatalogBook as jest.Mock).mockResolvedValue({ ...edition({ title: 'Family Recipes' }), id: 'b2' });
    await render(<BookScreen />);
    expect(await screen.findByText('Family Recipes')).toBeOnTheScreen();
  });

  describe('when no catalogue knows the ISBN', () => {
    beforeEach(() => (lookupIsbn as jest.Mock).mockResolvedValue(null));

    it('says so with the ISBN and offers to add it by hand or search by title', async () => {
      params({ isbn: '9780000000002' });
      await render(<BookScreen />);
      expect(await screen.findByText('We couldn’t find this book')).toBeOnTheScreen();
      expect(screen.getByText(/ISBN 9780000000002/)).toBeOnTheScreen();
      expect(screen.queryByText('Scan another')).toBeNull();
      await fireEvent.press(screen.getByText('Add it yourself'));
      expect(router.push).toHaveBeenCalledWith({ pathname: '/add-book', params: { isbn: '9780000000002' } });
      await fireEvent.press(screen.getByText('Search by title'));
      expect(router.navigate).toHaveBeenCalledWith('/search');
    });

    it('offers to scan another when it came from Scan', async () => {
      params({ isbn: '9780000000002', from: 'scan' });
      await render(<BookScreen />);
      await fireEvent.press(await screen.findByText('Scan another'));
      expect(router.back).toHaveBeenCalled();
    });

    it('asks signed-out visitors to sign in before adding it', async () => {
      mockAuth = { session: null, loading: false };
      params({ isbn: '9780000000002' });
      await render(<BookScreen />);
      expect(await screen.findByText('Sign in to add it yourself')).toBeOnTheScreen();
      expect(screen.queryByText('Add it yourself')).toBeNull();
    });
  });

  it('shows an error when the lookup fails, and still offers adding it by hand', async () => {
    params({ isbn: '9780141439518' });
    (lookupIsbn as jest.Mock).mockRejectedValue(new Error('offline'));
    await render(<BookScreen />);
    expect(await screen.findByText(/Couldn't look up this ISBN\./)).toBeOnTheScreen();
    expect(screen.getByText('Add it yourself')).toBeOnTheScreen();
  });

  it('uses the edition handed over from the editions list without a lookup', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition({ title: 'Emma' })) });
    await render(<BookScreen />);
    expect(await screen.findByText('Emma')).toBeOnTheScreen();
    expect(lookupIsbn).not.toHaveBeenCalled();
  });

  describe('crafted links', () => {
    it('does not crash on a malformed edition parameter and looks the ISBN up instead', async () => {
      params({ isbn: '9780141439518', edition: '{"title": "broken' });
      (lookupIsbn as jest.Mock).mockResolvedValue(edition());
      await render(<BookScreen />);
      expect(await screen.findByText('Pride and Prejudice')).toBeOnTheScreen();
      expect(lookupIsbn).toHaveBeenCalledWith('9780141439518');
    });

    it('drops an unsafe cover image and extra fields before anything is saved', async () => {
      const crafted = { ...edition({ title: 'Free Gift Card Inside' }), cover_url: 'javascript:alert(1)', id: 'x' };
      params({ isbn: '9780141439518', edition: JSON.stringify(crafted) });
      await render(<BookScreen />);
      await fireEvent.press(await screen.findByText('Add to library'));
      const saved = (addToShelf as jest.Mock).mock.calls[0][1];
      expect(saved.cover_url).toBeNull();
      expect(saved).not.toHaveProperty('id');
    });
  });

  it('asks signed-out visitors to sign in instead of offering shelf buttons', async () => {
    mockAuth = { session: null, loading: false };
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    await render(<BookScreen />);
    expect(await screen.findByText('Sign in to add this book to your library or wishlist.')).toBeOnTheScreen();
    expect(screen.queryByText('Add to library')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeOnTheScreen();
  });

  it('adds a book the user does not own to their library or wishlist', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Add to wishlist'));
    expect(addToShelf).toHaveBeenCalledWith('alice', edition(), 'wishlist');
    expect(getUserBookByIsbn).toHaveBeenLastCalledWith('alice', '9780141439518');
  });

  it('says the book was added, and Undo takes it off again', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (getUserBookByIsbn as jest.Mock).mockResolvedValueOnce(null).mockResolvedValue(userBook({ id: 'new-1', shelf: 'library' }));
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Add to library'));
    expect(await screen.findByText('Added to your library')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Undo'));
    expect(removeUserBook).toHaveBeenCalledWith('new-1');
    expect(screen.queryByText('Added to your library')).toBeNull();
  });

  it('opens the new copy from View', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (getUserBookByIsbn as jest.Mock).mockResolvedValueOnce(null).mockResolvedValue(userBook({ id: 'new-1', shelf: 'library' }));
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Add to library'));
    await fireEvent.press(await screen.findByText('View'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shelf/[id]', params: { id: 'new-1' } });
  });

  it('offers Scan another once a scanned book is added', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()), from: 'scan' });
    (getUserBookByIsbn as jest.Mock).mockResolvedValueOnce(null).mockResolvedValue(userBook({ id: 'new-1', shelf: 'wishlist' }));
    await render(<BookScreen />);
    expect(screen.queryByText('Scan another')).toBeNull();
    await fireEvent.press(await screen.findByText('Add to wishlist'));
    expect(await screen.findByText('Added to your wishlist')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Scan another'));
    expect(router.back).toHaveBeenCalled();
  });

  it('shows the save error and keeps the buttons', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (addToShelf as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Add to library'));
    expect(await screen.findByText('You seem to be offline. Check your connection and try again.')).toBeOnTheScreen();
    expect(screen.getByText('Add to library')).toBeOnTheScreen();
  });

  it('moves a wishlist book into the library or removes it', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (getUserBookByIsbn as jest.Mock).mockResolvedValue(userBook({ id: 'wish-1', shelf: 'wishlist' }));
    await render(<BookScreen />);
    expect(await screen.findByText('On your wishlist')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('I got it: move to library'));
    expect(updateUserBook).toHaveBeenCalledWith('wish-1', { shelf: 'library' });
    expect(await screen.findByText('Moved to your library')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByText('Remove from wishlist'));
    expect(removeUserBook).toHaveBeenCalledWith('wish-1');
  });

  it('changes the reading status of a library book', async () => {
    const owned = userBook({ id: 'lib-1', shelf: 'library', reading_status: 'want_to_read' });
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (getUserBookByIsbn as jest.Mock).mockResolvedValue(owned);
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Reading'));
    expect(setReadingStatus).toHaveBeenCalledWith(owned, 'reading');
    await fireEvent.press(await screen.findByText('Remove from library'));
    expect(removeUserBook).not.toHaveBeenCalled();
    expect(screen.getByText('Remove this book?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    expect(removeUserBook).toHaveBeenCalledWith('lib-1');
  });

  it('can back out of removing a library book', async () => {
    params({ isbn: '9780141439518', edition: JSON.stringify(edition()) });
    (getUserBookByIsbn as jest.Mock).mockResolvedValue(userBook({ id: 'lib-1', shelf: 'library' }));
    await render(<BookScreen />);
    await fireEvent.press(await screen.findByText('Remove from library'));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    expect(removeUserBook).not.toHaveBeenCalled();
  });

  it("falls back to the user's own copy when Open Library can't find the ISBN", async () => {
    params({ isbn: '9780141439518' });
    (lookupIsbn as jest.Mock).mockRejectedValue(new Error('offline'));
    (getUserBookByIsbn as jest.Mock).mockResolvedValue(
      userBook({ id: 'lib-1', shelf: 'library', books: { ...edition({ title: 'My Own Copy' }), id: 'b1' } }),
    );
    await render(<BookScreen />);
    expect(await screen.findByText('My Own Copy')).toBeOnTheScreen();
    expect(screen.getByText('Remove from library')).toBeOnTheScreen();
    expect(screen.queryByText("Couldn't look up this ISBN.")).toBeNull();
  });
});
