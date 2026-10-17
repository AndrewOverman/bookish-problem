import { act, renderHook } from '@testing-library/react-native';

import { refreshClubAlerts, resetClubAlerts, useClubAlerts } from '../clubAlerts';
import { getClubAlerts } from '../clubs';

jest.mock('../clubs', () => ({ getClubAlerts: jest.fn() }));

const invite = { kind: 'invite', clubId: 'c1', clubName: 'Readers', from: { id: 'u2', username: 'sam', display_name: null, avatar_url: null } };

beforeEach(() => {
  resetClubAlerts();
  jest.clearAllMocks();
});

describe('club alerts', () => {
  it('loads on open when polling, and shares the result with other screens', async () => {
    (getClubAlerts as jest.Mock).mockResolvedValue([invite]);
    const menu = await renderHook(() => useClubAlerts('me', { poll: true }));
    const page = await renderHook(() => useClubAlerts('me'));
    await act(async () => {});
    expect(getClubAlerts).toHaveBeenCalledWith('me');
    expect(menu.result.current).toEqual([invite]);
    expect(page.result.current).toEqual([invite]);
  });

  it('keeps the last alerts when a refresh fails', async () => {
    (getClubAlerts as jest.Mock).mockResolvedValueOnce([invite]).mockRejectedValueOnce(new Error('offline'));
    const { result } = await renderHook(() => useClubAlerts('me', { poll: true }));
    await act(async () => {});
    await act(() => refreshClubAlerts('me'));
    expect(result.current).toEqual([invite]);
  });

  it('shows nothing for a signed-out visitor', async () => {
    const { result } = await renderHook(() => useClubAlerts(undefined, { poll: true }));
    expect(result.current).toEqual([]);
    expect(getClubAlerts).not.toHaveBeenCalled();
  });
});
