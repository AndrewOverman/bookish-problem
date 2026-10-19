import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { userBook } from '../../testing/fixtures';
import { Bookshelf, emptyShelvesHeight, layoutShelves } from '../bookshelf/Bookshelf';

const noop = () => {};
const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } } };

describe('empty bookcase', () => {
  it.each(['spines', 'covers'] as const)('floats the message over the empty %s shelves', async (display) => {
    await render(<Bookshelf items={[]} loading={false} onRefresh={noop} emptyText="Nothing here yet" display={display} />);
    await fireEvent(screen.getByTestId('bookcase'), 'layout', layout);

    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
    // The message's box covers exactly the empty shelves, pulled up over them.
    const style = StyleSheet.flatten(screen.getByTestId('bookcase-empty').props.style);
    const height = emptyShelvesHeight(layoutShelves([], display, 400));
    expect(style.height).toBe(height);
    expect(style.marginTop).toBe(-height);
    expect(style.justifyContent).toBe('center');
  });

  it('shows no message while loading or when books are on the shelves', async () => {
    const { rerender } = await render(
      <Bookshelf items={[]} loading onRefresh={noop} emptyText="Nothing here yet" display="spines" />,
    );
    await fireEvent(screen.getByTestId('bookcase'), 'layout', layout);
    expect(screen.queryByText('Nothing here yet')).toBeNull();

    await rerender(
      <Bookshelf items={[userBook()]} loading={false} onRefresh={noop} emptyText="Nothing here yet" display="spines" />,
    );
    expect(screen.queryByText('Nothing here yet')).toBeNull();
  });

  it.each(['spines', 'list'] as const)('offers the first step on an empty %s library', async (display) => {
    const onPress = jest.fn();
    await render(
      <Bookshelf
        items={[]}
        loading={false}
        onRefresh={noop}
        emptyText="Nothing here yet"
        emptyAction={{ label: 'Scan a book', onPress }}
        display={display}
      />,
    );
    if (display !== 'list') await fireEvent(screen.getByTestId('bookcase'), 'layout', layout);
    await fireEvent.press(screen.getByText('Scan a book'));
    expect(onPress).toHaveBeenCalled();
  });
});
