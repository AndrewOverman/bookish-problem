import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { PageFade } from '../nav/PageFade';

function fakeNavigation(routes: { key: string; name: string }[], index = routes.length - 1) {
  const listeners: Record<string, (() => void)[]> = { focus: [], blur: [] };
  const state = { index, routes };
  return {
    state,
    listeners,
    getState: () => state,
    addListener: jest.fn((event: 'focus' | 'blur', cb: () => void) => {
      listeners[event].push(cb);
      return () => {
        listeners[event] = listeners[event].filter((l) => l !== cb);
      };
    }),
  };
}

describe('PageFade', () => {
  it('wraps a page and listens for it being left and returned to', async () => {
    const routes = [
      { key: 'tabs', name: '(tabs)' },
      { key: 'book', name: 'book/[isbn]' },
    ];
    const navigation = fakeNavigation(routes);
    const { unmount } = await render(
      <PageFade route={routes[1]} navigation={navigation}>
        <Text>Book page</Text>
      </PageFade>,
    );
    expect(screen.getByText('Book page')).toBeTruthy();
    expect(navigation.listeners.focus).toHaveLength(1);
    expect(navigation.listeners.blur).toHaveLength(1);
    await unmount();
    expect(navigation.listeners.focus).toHaveLength(0);
    expect(navigation.listeners.blur).toHaveLength(0);
  });

  it('leaves the open book alone, since it draws its own animation', async () => {
    const routes = [
      { key: 'tabs', name: '(tabs)' },
      { key: 'shelf', name: 'shelf/[id]' },
    ];
    const navigation = fakeNavigation(routes);
    await render(
      <PageFade route={routes[1]} navigation={navigation}>
        <Text>Open book</Text>
      </PageFade>,
    );
    expect(screen.getByText('Open book')).toBeTruthy();
    expect(navigation.addListener).not.toHaveBeenCalled();
  });

  it('handles coming back from the open book and from another page without errors', async () => {
    const routes = [{ key: 'tabs', name: '(tabs)' }];
    const navigation = fakeNavigation(routes, 0);
    await render(
      <PageFade route={routes[0]} navigation={navigation}>
        <Text>Library</Text>
      </PageFade>,
    );
    // The open book covers the page, then closes.
    navigation.state.routes = [...routes, { key: 'shelf', name: 'shelf/[id]' }];
    navigation.state.index = 1;
    navigation.listeners.blur.forEach((l) => l());
    navigation.listeners.focus.forEach((l) => l());
    // A book page covers it, then the back arrow returns.
    navigation.state.routes = [...routes, { key: 'book', name: 'book/[isbn]' }];
    navigation.listeners.blur.forEach((l) => l());
    navigation.listeners.focus.forEach((l) => l());
    expect(screen.getByText('Library')).toBeTruthy();
  });
});
