import { renderHook } from '@testing-library/react-native';
import { Platform, useWindowDimensions } from 'react-native';

import { FULL_SIDEBAR_MIN, NAV_ITEMS, phoneTabFor, useNavLayout, WIDE_MIN } from '../nav/navItems';
import { useTabPress } from '../nav/useTabPress';
import { sidebarEntryFor } from '../nav/WebSidebar';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const setWidth = (width: number) =>
  (useWindowDimensions as jest.Mock).mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });

describe('NAV_ITEMS', () => {
  it('lists the tabs in order, with Scan only on phones and Statistics only in the sidebar', () => {
    expect(NAV_ITEMS.map((i) => i.name)).toEqual(['index', 'search', 'scan', 'wishlist', 'friends', 'clubs', 'stats']);
    expect(NAV_ITEMS.filter((i) => i.phoneOnly).map((i) => i.name)).toEqual(['scan']);
    expect(NAV_ITEMS.filter((i) => i.wideOnly).map((i) => i.name)).toEqual(['stats']);
  });

  it('lists Book clubs in both menus, with a shorter label on the phone bar', () => {
    const clubs = NAV_ITEMS.find((i) => i.name === 'clubs');
    expect(clubs).toMatchObject({ title: 'Book clubs', shortTitle: 'Clubs' });
    expect(clubs?.phoneOnly).toBeFalsy();
    expect(clubs?.wideOnly).toBeFalsy();
  });

  it('gives every tab a title and both icons', () => {
    for (const item of NAV_ITEMS) {
      expect(item.title).toBeTruthy();
      expect(item.icon).toBeTruthy();
      expect(item.activeIcon).toBeTruthy();
    }
  });
});

describe('phoneTabFor', () => {
  it('keeps the Library tab lit on the screens opened from its header', () => {
    expect(['stats', 'settings', 'profile'].map(phoneTabFor)).toEqual(['index', 'index', 'index']);
  });

  it('leaves every other tab as it is', () => {
    expect(['index', 'search', 'scan', 'wishlist', 'friends', 'clubs'].map(phoneTabFor)).toEqual(['index', 'search', 'scan', 'wishlist', 'friends', 'clubs']);
  });
});

describe('sidebarEntryFor', () => {
  it.each([
    ['/', 'index'],
    ['/search', 'search'],
    ['/work/OL1W', 'search'],
    ['/friends', 'friends'],
    ['/friend/u2', 'friends'],
    ['/clubs', 'clubs'],
    ['/club/c1', 'clubs'],
    ['/settings', 'settings'],
    ['/profile', 'profile'],
    ['/stats', 'stats'],
  ])('lights the right entry on %s', (path, entry) => {
    expect(sidebarEntryFor(path)).toBe(entry);
  });

  it('lights nothing on a book page', () => {
    expect(sidebarEntryFor('/book/9780141439518')).toBeUndefined();
  });
});

describe('useNavLayout', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
  });

  it.each([
    [320, 'phone'],
    [WIDE_MIN - 1, 'phone'],
    [WIDE_MIN, 'rail'],
    [FULL_SIDEBAR_MIN - 1, 'rail'],
    [FULL_SIDEBAR_MIN, 'sidebar'],
    [1920, 'sidebar'],
  ])('on the web, %ipx wide uses the %s layout', async (width, layout) => {
    Platform.OS = 'web';
    setWidth(width);
    expect((await renderHook(() => useNavLayout())).result.current).toBe(layout);
  });

  it.each(['ios', 'android'] as const)('%s always uses the phone layout, even on tablets', async (os) => {
    Platform.OS = os;
    setWidth(1366);
    expect((await renderHook(() => useNavLayout())).result.current).toBe('phone');
  });
});

describe('useTabPress', () => {
  const routes = [
    { key: 'index-1', name: 'index', params: undefined },
    { key: 'search-1', name: 'search', params: { q: 'dune' } },
  ];

  async function setup(index = 0, defaultPrevented = false) {
    const navigation = {
      emit: jest.fn(() => ({ defaultPrevented })),
      navigate: jest.fn(),
    };
    const state = { index, routes };
    const { result } = await renderHook(() =>
      useTabPress({ state, navigation } as unknown as Parameters<typeof useTabPress>[0]),
    );
    return { navigation, result };
  }

  it('reports the focused tab', async () => {
    expect((await setup(1)).result.current.focusedName).toBe('search');
  });

  it('fires tabPress then switches to another tab', async () => {
    const { navigation, result } = await setup(0);
    result.current.press('search');
    expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'search-1', canPreventDefault: true });
    expect(navigation.navigate).toHaveBeenCalledWith('search', { q: 'dune' });
  });

  it('fires tabPress but stays put when the tab is already focused (e.g. scroll to top)', async () => {
    const { navigation, result } = await setup(1);
    result.current.press('search');
    expect(navigation.emit).toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('lets a screen cancel the switch', async () => {
    const { navigation, result } = await setup(0, true);
    result.current.press('search');
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('ignores tabs that do not exist, such as Scan on the web', async () => {
    const { navigation, result } = await setup(0);
    result.current.press('scan');
    expect(navigation.emit).not.toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});
