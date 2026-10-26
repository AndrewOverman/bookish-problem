import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ActivityCard, FriendActivity } from '../../lib/friendActivity';
import { AppState, type AppStateStatus } from 'react-native';

import { ActivityBanner, CARD_MS, FriendActivityBanner, POLL_MS, SHOW_DELAY_MS } from '../FriendActivityBanner';

const mockTake = jest.fn<Promise<FriendActivity[]>, []>();
jest.mock('../../lib/friendActivity', () => ({
  ...jest.requireActual('../../lib/friendActivity'),
  takeFriendActivity: () => mockTake(),
}));

let mockSession: { user: { id: string } } | null = null;
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ session: mockSession }) }));

const hobbit: ActivityCard = {
  type: 'event',
  id: 'e1',
  friendName: 'Maya',
  kind: 'finished',
  bookTitle: 'The Hobbit',
  coverUrl: null,
  userBookId: 'ub1',
};
const dune: ActivityCard = {
  ...hobbit,
  id: 'e2',
  friendName: 'Sam',
  kind: 'started',
  bookTitle: 'Dune',
  userBookId: 'ub2',
};

beforeEach(() => {
  jest.useFakeTimers();
  mockTake.mockReset();
  mockSession = null;
});
afterEach(() => jest.useRealTimers());

async function wait(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe('ActivityBanner', () => {
  it('shows one card at a time, then leaves on its own', async () => {
    const onDone = jest.fn();
    await render(<ActivityBanner cards={[hobbit, dune]} onDone={onDone} onOpen={jest.fn()} />);
    expect(screen.getByLabelText('Maya finished The Hobbit')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();

    await wait(CARD_MS);
    expect(screen.getByLabelText('Sam started Dune')).toBeTruthy();
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();

    await wait(CARD_MS);
    await wait(1000); // slides away
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('has no counter for a single card', async () => {
    await render(<ActivityBanner cards={[hobbit]} onDone={jest.fn()} onOpen={jest.fn()} />);
    expect(screen.queryByText('1 of 1')).toBeNull();
  });

  it('closes with the × button', async () => {
    const onDone = jest.fn();
    await render(<ActivityBanner cards={[hobbit, dune]} onDone={onDone} onOpen={jest.fn()} />);
    await fireEvent.press(screen.getByLabelText('Close friend news'));
    await wait(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('opens the friend’s copy when tapped, and closes', async () => {
    const onDone = jest.fn();
    const onOpen = jest.fn();
    await render(<ActivityBanner cards={[hobbit]} onDone={onDone} onOpen={onOpen} />);
    await fireEvent.press(screen.getByLabelText('Maya finished The Hobbit'));
    expect(onOpen).toHaveBeenCalledWith(hobbit);
    await wait(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('waits while the reader is holding it', async () => {
    const onDone = jest.fn();
    await render(<ActivityBanner cards={[hobbit, dune]} onDone={onDone} onOpen={jest.fn()} />);
    await fireEvent(screen.getByLabelText('Maya finished The Hobbit'), 'pressIn');
    await wait(CARD_MS * 3);
    expect(screen.getByLabelText('Maya finished The Hobbit')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('folds the rest into an "and N more" card', async () => {
    await render(
      <ActivityBanner cards={[{ type: 'more', id: 'more', count: 4 }]} onDone={jest.fn()} onOpen={jest.fn()} />,
    );
    expect(screen.getByText('And 4 more from your friends')).toBeTruthy();
  });
});

describe('FriendActivityBanner', () => {
  const event: FriendActivity = {
    id: 'e1',
    kind: 'started',
    happened_at: '2026-10-13T10:00:00Z',
    user_book_id: 'ub1',
    friend_id: 'maya',
    friend_username: 'maya',
    friend_display_name: 'Maya',
    friend_avatar_url: null,
    book_title: 'Dune',
    book_cover_url: null,
  };

  it('asks for nothing when signed out', async () => {
    await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
    await wait(SHOW_DELAY_MS);
    expect(mockTake).not.toHaveBeenCalled();
  });

  it('shows friends’ news shortly after the app opens', async () => {
    mockSession = { user: { id: 'alice' } };
    mockTake.mockResolvedValue([event]);
    await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
    expect(screen.queryByLabelText('Maya started Dune')).toBeNull();
    await wait(SHOW_DELAY_MS);
    expect(mockTake).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Maya started Dune')).toBeTruthy();
  });

  it('shows nothing when there is no news', async () => {
    mockSession = { user: { id: 'alice' } };
    mockTake.mockResolvedValue([]);
    await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
    await wait(SHOW_DELAY_MS);
    expect(screen.queryByLabelText('Close friend news')).toBeNull();
  });

  describe('checking again', () => {
    let onChange: ((state: AppStateStatus) => void) | undefined;

    beforeEach(() => {
      onChange = undefined;
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_, handler) => {
        onChange = handler as (state: AppStateStatus) => void;
        return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
      });
    });
    afterEach(() => jest.restoreAllMocks());

    async function switchTo(state: AppStateStatus) {
      await act(async () => onChange?.(state));
    }

    it('finds news that arrives while the app stays open', async () => {
      mockSession = { user: { id: 'alice' } };
      mockTake.mockResolvedValueOnce([]).mockResolvedValue([event]);
      await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
      await wait(SHOW_DELAY_MS);
      expect(screen.queryByLabelText('Maya started Dune')).toBeNull();
      await wait(POLL_MS + SHOW_DELAY_MS);
      expect(mockTake).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('Maya started Dune')).toBeTruthy();
    });

    it('looks again as soon as the reader comes back to the app', async () => {
      mockSession = { user: { id: 'alice' } };
      mockTake.mockResolvedValueOnce([]).mockResolvedValue([event]);
      await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
      await wait(SHOW_DELAY_MS);
      await switchTo('background');
      await wait(5000);
      await switchTo('active');
      await wait(SHOW_DELAY_MS);
      expect(mockTake).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('Maya started Dune')).toBeTruthy();
    });

    it('does not look while the app is in the background', async () => {
      mockSession = { user: { id: 'alice' } };
      mockTake.mockResolvedValue([]);
      await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
      await wait(SHOW_DELAY_MS);
      await switchTo('background');
      await wait(POLL_MS * 3);
      expect(mockTake).toHaveBeenCalledTimes(1);
    });

    it('does not use up news while a banner is still showing', async () => {
      mockSession = { user: { id: 'alice' } };
      mockTake.mockResolvedValue([event]);
      await render(<FriendActivityBanner bottom={0} left={0} right={0} />);
      await wait(SHOW_DELAY_MS);
      await fireEvent(screen.getByLabelText('Maya started Dune'), 'pressIn');
      await wait(POLL_MS + SHOW_DELAY_MS);
      expect(mockTake).toHaveBeenCalledTimes(1);
    });
  });
});
