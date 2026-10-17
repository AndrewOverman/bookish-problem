import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  castVote,
  clubBook,
  createClub,
  createPoll,
  daysBetween,
  endOfDay,
  inviteToClub,
  isPollOpen,
  joinClub,
  listMyClubs,
  listPolls,
  parseIsoDate,
  pollClosingLabel,
  readingProgress,
  setClubBook,
  tallyPoll,
  type Poll,
} from '../clubs';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));

beforeEach(() => mock.reset());

const options = [
  { id: 'o1', position: 0, work_key: 'OL1W', title: 'Emma', authors: ['Jane Austen'], cover_url: null },
  { id: 'o2', position: 1, work_key: 'OL2W', title: 'Beloved', authors: ['Toni Morrison'], cover_url: null },
  { id: 'o3', position: 2, work_key: 'OL3W', title: 'Middlemarch', authors: ['George Eliot'], cover_url: null },
];

describe('clubs', () => {
  it('lists the user’s clubs and invitations, with each club’s owner', async () => {
    mock.respond('book_club_members', {
      data: [
        { status: 'joined', club: { id: 'c1', name: 'Tuesday readers' } },
        { status: 'invited', club: null },
      ],
    });
    await expect(listMyClubs('me')).resolves.toEqual([{ status: 'joined', club: { id: 'c1', name: 'Tuesday readers' } }]);
    const query = mock.queries('book_club_members')[0];
    expect(mock.arg(query, 'eq', 1)).toBe('me');
    expect(mock.arg(query, 'select')).toContain('owner:profiles!book_clubs_owner_id_fkey');
  });

  it('trims the name of a new club', async () => {
    mock.respond('book_clubs', { data: { id: 'c1', name: 'Readers' } });
    await createClub('  Readers  ');
    expect(mock.arg(mock.queries('book_clubs')[0], 'insert')).toEqual({ name: 'Readers' });
  });

  it('sets the book and reading dates in one update', async () => {
    await setClubBook('c1', { work_key: 'OL1W', title: 'Dune', authors: ['Frank Herbert'], cover_url: null }, '2026-10-17', '2026-11-16');
    expect(mock.arg(mock.queries('book_clubs')[0], 'update')).toEqual({
      book_work_key: 'OL1W',
      book_title: 'Dune',
      book_authors: ['Frank Herbert'],
      book_cover_url: null,
      reading_starts: '2026-10-17',
      reading_ends: '2026-11-16',
    });
  });

  it('reads the club’s book back, or null before one is chosen', () => {
    const club = { book_work_key: 'OL1W', book_title: 'Dune', book_authors: ['Frank Herbert'], book_cover_url: null };
    expect(clubBook(club as never)).toEqual({ work_key: 'OL1W', title: 'Dune', authors: ['Frank Herbert'], cover_url: null });
    expect(clubBook({ ...club, book_title: null } as never)).toBeNull();
  });

  it('invites several friends at once, and skips an empty list', async () => {
    await inviteToClub('c1', []);
    expect(mock.queries()).toHaveLength(0);
    await inviteToClub('c1', ['u2', 'u3']);
    expect(mock.arg(mock.queries('book_club_members')[0], 'insert')).toEqual([
      { club_id: 'c1', user_id: 'u2' },
      { club_id: 'c1', user_id: 'u3' },
    ]);
  });

  it('joins by marking the user’s own invitation joined', async () => {
    await joinClub('c1', 'me');
    const query = mock.queries('book_club_members')[0];
    expect(mock.arg(query, 'update')).toEqual({ status: 'joined' });
    expect(query.calls.filter((c) => c[0] === 'eq')).toEqual([['eq', 'club_id', 'c1'], ['eq', 'user_id', 'me']]);
  });
});

describe('polls', () => {
  it('lists polls with their books in order', async () => {
    mock.respond('book_club_polls', {
      data: [{ id: 'p1', question: 'Next?', options: [options[1], options[0]], votes: null }],
    });
    const [poll] = await listPolls('c1');
    expect(poll.options.map((o) => o.title)).toEqual(['Emma', 'Beloved']);
    expect(poll.votes).toEqual([]);
  });

  it('starts a poll in one call', async () => {
    mock.respond('rpc:create_club_poll', { data: 'p1' });
    const closes = new Date('2026-10-20T23:59:59Z');
    await expect(createPoll('c1', ' Next? ', closes, [options[0], options[1]])).resolves.toBe('p1');
    expect(mock.client.rpc).toHaveBeenCalledWith('create_club_poll', {
      club: 'c1',
      question: 'Next?',
      closes_at: closes.toISOString(),
      books: [options[0], options[1]],
    });
  });

  it('votes through the database function, which replaces an earlier vote', async () => {
    await castVote('p1', 'o2');
    expect(mock.client.rpc).toHaveBeenCalledWith('cast_club_vote', { poll: 'p1', option: 'o2' });
  });

  it('passes on errors', async () => {
    mock.respond('rpc:cast_club_vote', { error: new Error('Poll closed') });
    await expect(castVote('p1', 'o2')).rejects.toThrow('Poll closed');
  });

  const poll = (votes: Poll['votes']): Poll => ({
    id: 'p1',
    club_id: 'c1',
    question: 'Next?',
    closes_at: '2026-10-20T23:59:59Z',
    created_at: '2026-10-17T00:00:00Z',
    options,
    votes,
  });

  it('counts votes per book and finds the leader', () => {
    const tally = tallyPoll(
      poll([
        { user_id: 'a', option_id: 'o2' },
        { user_id: 'b', option_id: 'o2' },
        { user_id: 'c', option_id: 'o1' },
      ]),
    );
    expect(tally).toEqual({ counts: { o1: 1, o2: 2, o3: 0 }, total: 3, leaders: ['o2'] });
  });

  it('reports a tie, and no leader before anyone votes', () => {
    expect(tallyPoll(poll([{ user_id: 'a', option_id: 'o1' }, { user_id: 'b', option_id: 'o3' }])).leaders).toEqual(['o1', 'o3']);
    expect(tallyPoll(poll([])).leaders).toEqual([]);
  });

  it('is open until its closing time', () => {
    expect(isPollOpen(poll([]), new Date('2026-10-20T23:59:58Z'))).toBe(true);
    expect(isPollOpen(poll([]), new Date('2026-10-20T23:59:59Z'))).toBe(false);
  });

  it('says when it closes', () => {
    const now = new Date(2026, 9, 17, 12);
    expect(pollClosingLabel({ closes_at: endOfDay(now).toISOString() }, now)).toBe('Closes today');
    expect(pollClosingLabel({ closes_at: endOfDay(new Date(2026, 9, 18)).toISOString() }, now)).toBe('Closes tomorrow');
    expect(pollClosingLabel({ closes_at: endOfDay(new Date(2026, 9, 24)).toISOString() }, now)).toBe('Closes Sat, Oct 24');
    expect(pollClosingLabel({ closes_at: new Date(2026, 9, 16, 23, 59).toISOString() }, now)).toBe('Closed Fri, Oct 16');
  });
});

describe('dates', () => {
  it('parses real dates only', () => {
    expect(parseIsoDate('2026-11-30')).toEqual(new Date(2026, 10, 30));
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('next week')).toBeNull();
  });

  it('counts whole days across a clock change', () => {
    expect(daysBetween(new Date(2026, 9, 30), new Date(2026, 10, 2))).toBe(3);
  });

  it('shows how far through the reading window the club is', () => {
    const club = { reading_starts: '2026-10-17', reading_ends: '2026-10-26' };
    expect(readingProgress(club, new Date(2026, 9, 15))).toEqual({ label: 'Starts in 2 days', fraction: 0 });
    expect(readingProgress(club, new Date(2026, 9, 16))).toEqual({ label: 'Starts tomorrow', fraction: 0 });
    expect(readingProgress(club, new Date(2026, 9, 17))).toEqual({ label: '9 days left', fraction: 0.1 });
    expect(readingProgress(club, new Date(2026, 9, 25))).toEqual({ label: '1 day left', fraction: 0.9 });
    expect(readingProgress(club, new Date(2026, 9, 26))).toEqual({ label: 'Last day', fraction: 1 });
    expect(readingProgress(club, new Date(2026, 9, 27))).toEqual({ label: 'Ended Mon, Oct 26', fraction: 1 });
    expect(readingProgress({ reading_starts: null, reading_ends: null })).toBeNull();
  });
});
