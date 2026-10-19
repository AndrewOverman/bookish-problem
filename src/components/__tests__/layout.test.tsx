import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { DetailHeader, pageStyle, PAGE_GUTTER, PAGE_WIDTHS, useDetailNav } from '../layout';

let mockLayout: 'phone' | 'sidebar' = 'sidebar';
let mockCanGoBack = false;
const mockSetOptions = jest.fn();
const mockGoBack = jest.fn();

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  useNavigation: () => ({ setOptions: mockSetOptions, canGoBack: () => mockCanGoBack, goBack: mockGoBack }),
}));
jest.mock('../nav/navItems', () => ({
  ...jest.requireActual('../nav/navItems'),
  useNavLayout: () => mockLayout,
}));

const FRIENDS = { label: 'Friends', href: '/friends' } as const;

beforeEach(() => {
  jest.clearAllMocks();
  mockLayout = 'sidebar';
  mockCanGoBack = false;
});

describe('pageStyle', () => {
  const widest = PAGE_WIDTHS.wide + PAGE_GUTTER * 2;

  it('starts narrower pages at the same left edge as the widest ones', () => {
    const area = widest + 200;
    expect(pageStyle('wide', true, area)).toMatchObject({ marginLeft: 100, maxWidth: widest });
    expect(pageStyle('narrow', true, area)).toMatchObject({ marginLeft: 100, maxWidth: PAGE_WIDTHS.narrow + PAGE_GUTTER * 2 });
  });

  it('keeps every page flush with the sidebar when the window is narrower than the widest page', () => {
    expect(pageStyle('regular', true, 900)).toMatchObject({ marginLeft: 0 });
  });

  it('adds nothing on phones', () => {
    expect(pageStyle('regular', false, 400)).toBeUndefined();
  });
});

describe('DetailHeader', () => {
  it('shows the title with a link back to the parent page when there is no history', async () => {
    await render(<DetailHeader title="Sam Carter" parent={FRIENDS} />);
    expect(screen.getByText('Sam Carter')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Back to Friends'));
    expect(router.navigate).toHaveBeenCalledWith('/friends');
  });

  it('goes back where you came from when there is history', async () => {
    mockCanGoBack = true;
    await render(<DetailHeader title="Sam Carter" parent={FRIENDS} />);
    await fireEvent.press(screen.getByLabelText('Back'));
    expect(mockGoBack).toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('draws nothing on phones, which keep the navigation bar', async () => {
    mockLayout = 'phone';
    await render(<DetailHeader title="Sam Carter" parent={FRIENDS} />);
    expect(screen.queryByText('Sam Carter')).toBeNull();
  });
});

function NavProbe() {
  useDetailNav(FRIENDS);
  return null;
}

describe('useDetailNav', () => {
  it('hides the navigation bar on wide screens', async () => {
    await render(<NavProbe />);
    expect(mockSetOptions).toHaveBeenCalledWith({ headerShown: false, headerLeft: undefined });
  });

  it('gives phones a back arrow to the parent page when opened from a link', async () => {
    mockLayout = 'phone';
    await render(<NavProbe />);
    const options = mockSetOptions.mock.calls[0][0];
    expect(options.headerShown).toBe(true);
    await render(options.headerLeft());
    await fireEvent.press(screen.getByLabelText('Back to Friends'));
    expect(router.navigate).toHaveBeenCalledWith('/friends');
  });

  it('leaves the normal back arrow alone when there is history', async () => {
    mockLayout = 'phone';
    mockCanGoBack = true;
    await render(<NavProbe />);
    expect(mockSetOptions).toHaveBeenCalledWith({ headerShown: true, headerLeft: undefined });
  });
});
