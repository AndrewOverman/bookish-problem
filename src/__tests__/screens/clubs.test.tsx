import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import ClubsScreen from '../../app/(tabs)/clubs';
import ClubScreen from '../../app/club/[id]';
import { searchWorks } from '../../lib/bookApi';
import {
  addClubBookToLibrary,
  addPost,
  castVote,
  getClubAlerts,
  listPastBooks,
  listProgress,
  listRatings,
  rateClubBook,
  setMeeting,
  setProgress,
  createClub,
  createPoll,
  getClub,
  inviteToClub,
  joinClub,
  listMembers,
  listMyClubs,
  listPolls,
  setClubBook,
} from '../../lib/clubs';
import { listFriendships } from '../../lib/friends';
import type { Work } from '../../lib/types';

const mockSetOptions = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: 'c1' }),
    useNavigation: () => ({ setOptions: mockSetOptions, canGoBack: () => true, goBack: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'me' } }, loading: false }) }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('../../lib/bookApi', () => ({ searchWorks: jest.fn() }));
jest.mock('../../lib/friends', () => ({ listFriendships: jest.fn() }));
jest.mock('../../lib/clubs', () => ({
  ...jest.requireActual('../../lib/clubs'),
  listMyClubs: jest.fn(),
  createClub: jest.fn(),
  joinClub: jest.fn(async () => {}),
  removeFromClub: jest.fn(async () => {}),
  getClub: jest.fn(),
  listMembers: jest.fn(),
  listPolls: jest.fn(),
  inviteToClub: jest.fn(async () => {}),
  setClubBook: jest.fn(async () => {}),
  createPoll: jest.fn(async () => {}),
  castVote: jest.fn(async () => {}),
  endPoll: jest.fn(async () => {}),
  deletePoll: jest.fn(async () => {}),
  deleteClub: jest.fn(async () => {}),
  listPosts: jest.fn(async () => []),
  listProgress: jest.fn(async () => []),
  listRatings: jest.fn(async () => []),
  listPastBooks: jest.fn(async () => []),
  addPost: jest.fn(async () => {}),
  deletePost: jest.fn(async () => {}),
  setProgress: jest.fn(async () => {}),
  rateClubBook: jest.fn(async () => {}),
  setMeeting: jest.fn(async () => {}),
  setAutoAdd: jest.fn(async () => {}),
  addClubBookToLibrary: jest.fn(async () => false),
  getClubAlerts: jest.fn(async () => []),
}));

const me = { id: 'me', username: 'me', display_name: 'Me', avatar_url: null };
const sam = { id: 'u2', username: 'sam', display_name: 'Sam Carter', avatar_url: null };
const jo = { id: 'u3', username: 'jo', display_name: 'Jo', avatar_url: null };

const club = {
  id: 'c1',
  owner_id: 'me',
  name: 'Tuesday readers',
  book_work_key: null,
  book_title: null,
  book_authors: [],
  book_cover_url: null,
  reading_starts: null,
  reading_ends: null,
  created_at: '2026-10-17T00:00:00Z',
};

const reading = {
  ...club,
  book_work_key: 'OL1W',
  book_title: 'Dune',
  book_authors: ['Frank Herbert'],
  reading_starts: '2026-10-01',
  reading_ends: '2099-12-31',
  book_round: 'r1',
};

const work = (key: string, title: string): Work => ({ key, title, authors: ['Someone'], firstPublishYear: 2000, editionCount: 1, coverUrl: null });

beforeEach(() => {
  jest.clearAllMocks();
  (listMyClubs as jest.Mock).mockResolvedValue([]);
  (getClub as jest.Mock).mockResolvedValue(club);
  (listMembers as jest.Mock).mockResolvedValue([
    { user_id: 'me', status: 'joined', auto_add: true, added_round: null, profile: me },
    { user_id: 'u2', status: 'invited', profile: sam },
  ]);
  (listPolls as jest.Mock).mockResolvedValue([]);
  (listFriendships as jest.Mock).mockResolvedValue([
    { id: 'f1', status: 'accepted', incoming: false, friend: sam },
    { id: 'f2', status: 'accepted', incoming: true, friend: jo },
  ]);
});

describe('book clubs page', () => {
  it('creates a club and opens it', async () => {
    (createClub as jest.Mock).mockResolvedValue({ ...club, id: 'new' });
    await render(<ClubsScreen />);
    expect(await screen.findByText('No book clubs yet')).toBeOnTheScreen();
    // The empty state has no button of its own; the phone's + in the navigation bar starts a club.
    expect(screen.queryByText('Start a book club')).toBeNull();
    const { headerRight } = mockSetOptions.mock.calls.at(-1)[0];
    expect(headerRight().props.accessibilityLabel).toBe('New club');
    await act(() => headerRight().props.onPress());
    await fireEvent.changeText(screen.getByLabelText('Club name'), ' Sci-fi night ');
    await fireEvent.press(screen.getByText('Create club'));
    expect(createClub).toHaveBeenCalledWith('Sci-fi night');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/club/[id]', params: { id: 'new' } });
  });

  it('points someone with no friends to Friends first', async () => {
    (listFriendships as jest.Mock).mockResolvedValue([]);
    await render(<ClubsScreen />);
    await fireEvent.press(await screen.findByText('Find friends'));
    expect(router.navigate).toHaveBeenCalledWith('/friends');
  });

  it('lists clubs with their book, and lets an invited friend join', async () => {
    (listMyClubs as jest.Mock).mockResolvedValue([
      { status: 'invited', club: { ...club, id: 'c2', name: 'Poetry pals', owner: sam } },
      { status: 'joined', club: { ...club, book_title: 'Dune', owner: me } },
    ]);
    await render(<ClubsScreen />);
    expect(await screen.findByText('Sam Carter invited you')).toBeOnTheScreen();
    expect(screen.getByText('Dune')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Join'));
    expect(joinClub).toHaveBeenCalledWith('c2', 'me');
  });
});

describe('club page', () => {
  it('invites friends who are not in the club yet', async () => {
    await render(<ClubScreen />);
    await fireEvent.press(await screen.findByText('Invite friends'));
    // Sam is already invited, so only Jo is offered.
    expect(screen.getAllByText('Invite')).toHaveLength(1);
    expect(screen.getByText('Jo')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Invite'));
    expect(inviteToClub).toHaveBeenCalledWith('c1', ['u3']);
  });

  it('lets the owner choose the book and how long to read it', async () => {
    jest.useFakeTimers();
    try {
      (searchWorks as jest.Mock).mockResolvedValue([work('OL1W', 'Dune')]);
      await render(<ClubScreen />);
      await fireEvent.press(await screen.findByText('Choose a book'));
      await fireEvent.changeText(screen.getByLabelText('Search for a book'), 'dune');
      await act(() => jest.advanceTimersByTimeAsync(400));
      await fireEvent.press(await screen.findByLabelText('Add Dune'));
      await fireEvent.press(screen.getByText('2 weeks'));
      await fireEvent.press(screen.getByText('Save'));
      expect(setClubBook).toHaveBeenCalledWith(
        'c1',
        { work_key: 'OL1W', title: 'Dune', authors: ['Someone'], cover_url: null },
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      const [, , starts, ends] = (setClubBook as jest.Mock).mock.calls[0];
      expect((Date.parse(ends) - Date.parse(starts)) / 86_400_000).toBe(14);
    } finally {
      jest.useRealTimers();
    }
  });

  it('starts a poll with up to 5 books from search', async () => {
    jest.useFakeTimers();
    try {
      (searchWorks as jest.Mock).mockResolvedValue([1, 2, 3, 4, 5, 6].map((n) => work(`OL${n}W`, `Book ${n}`)));
      await render(<ClubScreen />);
      await fireEvent.press(await screen.findByText('New poll'));
      expect(screen.getByText('Add at least 2 books to start the poll.')).toBeOnTheScreen();
      await fireEvent.changeText(screen.getByLabelText('Search for a book'), 'book');
      await act(() => jest.advanceTimersByTimeAsync(400));
      for (const n of [1, 2, 3, 4, 5]) await fireEvent.press(await screen.findByLabelText(`Add Book ${n}`));
      expect(screen.getByText('5 of 5')).toBeOnTheScreen();
      // The search box goes away once the poll is full.
      expect(screen.queryByLabelText('Search for a book')).toBeNull();
      await fireEvent.press(screen.getByText('1 week'));
      await fireEvent.press(screen.getByText('Start poll'));
      const [clubId, question, closesAt, books] = (createPoll as jest.Mock).mock.calls[0];
      expect(clubId).toBe('c1');
      expect(question).toBe('What should we read next?');
      expect(books.map((b: { title: string }) => b.title)).toEqual(['Book 1', 'Book 2', 'Book 3', 'Book 4', 'Book 5']);
      expect((closesAt as Date).getHours()).toBe(23);
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets members vote, and shows the counts', async () => {
    (getClub as jest.Mock).mockResolvedValue({ ...club, owner_id: 'u2' });
    (listMembers as jest.Mock).mockResolvedValue([
      { user_id: 'u2', status: 'joined', auto_add: true, added_round: null, profile: sam },
      { user_id: 'me', status: 'joined', auto_add: true, added_round: null, profile: me },
    ]);
    (listPolls as jest.Mock).mockResolvedValue([
      {
        id: 'p1',
        club_id: 'c1',
        question: 'Next?',
        closes_at: new Date(Date.now() + 86_400_000 * 3).toISOString(),
        created_at: '2026-10-17T00:00:00Z',
        options: [
          { id: 'o1', position: 0, work_key: 'OL1W', title: 'Emma', authors: [], cover_url: null },
          { id: 'o2', position: 1, work_key: 'OL2W', title: 'Beloved', authors: [], cover_url: null },
        ],
        votes: [{ user_id: 'u2', option_id: 'o1' }],
      },
    ]);
    await render(<ClubScreen />);
    const poll = await screen.findByTestId('poll-p1');
    expect(within(poll).getByText('1 vote · Tap a book to vote')).toBeOnTheScreen();
    // Not the owner: no poll or book controls.
    expect(screen.queryByText('New poll')).toBeNull();
    expect(screen.queryByText('End poll now')).toBeNull();
    expect(screen.getByText('Leave club')).toBeOnTheScreen();
    await fireEvent.press(within(poll).getByLabelText('Beloved, 0 votes'));
    expect(castVote).toHaveBeenCalledWith('p1', 'o2');
  });

  it('shows an invitation to join instead of the polls', async () => {
    (getClub as jest.Mock).mockResolvedValue({ ...club, owner_id: 'u2' });
    (listMembers as jest.Mock).mockResolvedValue([
      { user_id: 'u2', status: 'joined', auto_add: true, added_round: null, profile: sam },
      { user_id: 'me', status: 'invited', profile: me },
    ]);
    await render(<ClubScreen />);
    expect(await screen.findByText('Sam Carter invited you to join Tuesday readers.')).toBeOnTheScreen();
    expect(listPolls).not.toHaveBeenCalled();
    expect(screen.queryByText('Polls')).toBeNull();
    await fireEvent.press(screen.getByText('Join'));
    expect(joinClub).toHaveBeenCalledWith('c1', 'me');
  });
});

describe('club extras', () => {
  it('lets members post in the discussion about the current book', async () => {
    (getClub as jest.Mock).mockResolvedValue(reading);
    await render(<ClubScreen />);
    await fireEvent.changeText(await screen.findByLabelText('New post'), '  Loving the sandworms ');
    await fireEvent.press(screen.getByLabelText('Post'));
    expect(addPost).toHaveBeenCalledWith('c1', 'r1', 'Loving the sandworms');
  });

  it('checks in progress and shows each member’s', async () => {
    (getClub as jest.Mock).mockResolvedValue(reading);
    (listProgress as jest.Mock).mockResolvedValue([{ user_id: 'me', percent: 40, updated_at: '' }]);
    await render(<ClubScreen />);
    expect(await screen.findByLabelText('40% read')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Finished the book'));
    expect(setProgress).toHaveBeenCalledWith('c1', 100);
    await fireEvent.changeText(screen.getByLabelText('Percent read'), '62');
    await fireEvent.press(screen.getByLabelText('Save percent'));
    expect(setProgress).toHaveBeenCalledWith('c1', 62);
  });

  it('asks for a rating once the reading window is over, and shows past books', async () => {
    (getClub as jest.Mock).mockResolvedValue({ ...reading, reading_ends: '2026-10-02' });
    (listRatings as jest.Mock).mockResolvedValue([
      { book_round: 'r0', user_id: 'me', rating: 4 },
      { book_round: 'r0', user_id: 'u2', rating: 5 },
    ]);
    (listPastBooks as jest.Mock).mockResolvedValue([
      { book_round: 'r0', book_work_key: 'OL9W', book_title: 'Emma', book_authors: [], book_cover_url: null, reading_starts: '2026-09-01', reading_ends: '2026-09-30' },
    ]);
    await render(<ClubScreen />);
    expect(await screen.findByText('Reading’s over. How was it?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('4 stars'));
    expect(rateClubBook).toHaveBeenCalledWith('c1', 4);
    expect(screen.getByText('Books we’ve read')).toBeOnTheScreen();
    expect(screen.getByText('4.5 from 2 members')).toBeOnTheScreen();
  });

  it('hides rating while the book is still being read', async () => {
    (getClub as jest.Mock).mockResolvedValue(reading);
    await render(<ClubScreen />);
    await screen.findByText('Discussion');
    expect(screen.queryByText('Reading’s over. How was it?')).toBeNull();
  });

  it('lets the owner set when and where to meet', async () => {
    (getClub as jest.Mock).mockResolvedValue(reading);
    await render(<ClubScreen />);
    await fireEvent.press(await screen.findByText('Set meeting'));
    await fireEvent.changeText(screen.getByLabelText('Meeting date'), '2026-11-21');
    await fireEvent.changeText(screen.getByLabelText('Meeting time'), '7:30 pm');
    await fireEvent.changeText(screen.getByLabelText('Meeting place'), 'Joe’s Café');
    await fireEvent.press(screen.getByText('Save'));
    expect(setMeeting).toHaveBeenCalledWith('c1', new Date(2026, 10, 21, 19, 30), 'Joe’s Café');
  });

  it('says when the club book was added to the library', async () => {
    (getClub as jest.Mock).mockResolvedValue(reading);
    (addClubBookToLibrary as jest.Mock).mockResolvedValueOnce(true);
    await render(<ClubScreen />);
    expect(await screen.findByText('Added Dune to your library as Want to read.')).toBeOnTheScreen();
  });

  it('lists polls waiting for a vote on the Book clubs page', async () => {
    (getClubAlerts as jest.Mock).mockResolvedValue([
      { kind: 'poll', clubId: 'c1', clubName: 'Tuesday readers', pollId: 'p1', question: 'Next?', closesAt: new Date(Date.now() + 3_600_000).toISOString() },
    ]);
    await render(<ClubsScreen />);
    expect(await screen.findByText('Waiting for your vote')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Vote ›'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/club/[id]', params: { id: 'c1' } });
  });
});
