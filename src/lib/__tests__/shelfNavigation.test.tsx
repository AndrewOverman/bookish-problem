import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { userBook } from '../../testing/fixtures';
import { createSupabaseMock } from '../../testing/supabaseMock';

import { openedRect, openShelfBook, peekUserBook } from '../openBook';
import { useShelfDisplay } from '../preferences';

const mock = createSupabaseMock();
// A getter, because jest.mock is hoisted above `mock`'s definition.
jest.mock('../supabase', () => ({ get supabase() { return mock.client; }, isSupabaseConfigured: true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

beforeEach(() => {
  mock.reset();
  jest.clearAllMocks();
});

describe('openShelfBook', () => {
  it('opens the copy with the rectangle it grows out of, rounded', () => {
    const item = userBook({ id: 'copy-9' });
    openShelfBook(item, { x: 10.4, y: 20.6, width: 33.2, height: 150.5 }, 'spines');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/shelf/[id]',
      params: { id: 'copy-9', from: 'spines', x: '10', y: '21', w: '33', h: '151' },
    });
  });

  it('opens without an animation origin when none is known', () => {
    openShelfBook(userBook({ id: 'copy-8' }), null, 'covers');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/shelf/[id]', params: { id: 'copy-8' } });
  });

  it('remembers the copy so the book screen can draw it on its first frame', () => {
    const item = userBook({ id: 'copy-7' });
    expect(peekUserBook('copy-7')).toBeUndefined();
    openShelfBook(item, null, 'spines');
    expect(peekUserBook('copy-7')).toBe(item);
  });
});

describe('useShelfDisplay', () => {
  // The setting is cached per user at module level, so each test signs in as someone new.
  let n = 0;
  const newUser = () => `user-${++n}`;

  it('shows spines until someone signs in', async () => {
    const { result } = await renderHook(() => useShelfDisplay(undefined));
    expect(result.current.display).toBe('spines');
    expect(mock.queries()).toHaveLength(0);
  });

  it('loads the saved setting from the profile', async () => {
    mock.respond('profiles', { data: { shelf_display: 'covers' } });
    const alice = newUser();
    const { result } = await renderHook(() => useShelfDisplay(alice));
    await waitFor(() => expect(result.current.display).toBe('covers'));
    expect(mock.queries('profiles')[0].calls).toEqual(
      expect.arrayContaining([['select', 'shelf_display'], ['eq', 'id', alice]]),
    );
  });

  it('loads the list style', async () => {
    mock.respond('profiles', { data: { shelf_display: 'list' } });
    const user = newUser();
    const { result } = await renderHook(() => useShelfDisplay(user));
    await waitFor(() => expect(result.current.display).toBe('list'));
  });

  it.each([
    ['the column is missing (migration 0002 not run)', { error: new Error('column does not exist') }],
    ['there is no profile', { data: null }],
    ['the value is unexpected', { data: { shelf_display: 'stacks' } }],
  ])('falls back to spines when %s', async (_why, response) => {
    mock.respond('profiles', response);
    const user = newUser();
    const { result } = await renderHook(() => useShelfDisplay(user));
    await waitFor(() => expect(mock.queries('profiles')).toHaveLength(1));
    expect(result.current.display).toBe('spines');
  });

  it('updates every shelf at once and saves to the profile', async () => {
    mock.respond('profiles', { data: { shelf_display: 'spines' } });
    const alice = newUser();
    const a = await renderHook(() => useShelfDisplay(alice));
    const b = await renderHook(() => useShelfDisplay(alice));
    await waitFor(() => expect(mock.queries('profiles').length).toBeGreaterThan(0));

    await act(() => a.result.current.setDisplay('covers'));
    expect(a.result.current.display).toBe('covers');
    expect(b.result.current.display).toBe('covers');
    const save = mock.queries('profiles').at(-1)!;
    expect(save.calls).toEqual([['update', { shelf_display: 'covers' }], ['eq', 'id', alice]]);
  });

  it('puts the old setting back if saving fails', async () => {
    mock.respond('profiles', { data: { shelf_display: 'spines' } });
    const user = newUser();
    const { result } = await renderHook(() => useShelfDisplay(user));
    await waitFor(() => expect(mock.queries('profiles')).toHaveLength(1));

    mock.respond('profiles', { error: new Error('offline') });
    await act(async () => {
      await expect(result.current.setDisplay('covers')).rejects.toThrow('offline');
    });
    expect(result.current.display).toBe('spines');
  });

  it('does nothing when signed out', async () => {
    const { result } = await renderHook(() => useShelfDisplay(undefined));
    await act(() => result.current.setDisplay('covers'));
    expect(result.current.display).toBe('spines');
    expect(mock.queries()).toHaveLength(0);
  });
});

describe('openedRect', () => {
  it('fills the window on phones', () => {
    expect(openedRect(390, 844, false)).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });

  it('opens into a centred spread on wide screens, capped in size', () => {
    expect(openedRect(1600, 1000, true)).toEqual({ x: 260, y: 120, width: 1080, height: 760 });
  });

  it('keeps a margin around the spread on smaller wide windows', () => {
    expect(openedRect(900, 700, true)).toEqual({ x: 40, y: 40, width: 820, height: 620 });
  });
});
