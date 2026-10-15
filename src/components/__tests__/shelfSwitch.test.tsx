import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { book, userBook } from '../../testing/fixtures';
import { Bookshelf } from '../bookshelf/Bookshelf';

const noop = () => {};

const items = [
  userBook({ id: 'copy-1', reading_status: 'want_to_read' }),
  userBook({ id: 'copy-2', reading_status: 'reading', books: book({ id: 'book-2', title: 'Emma' }) }),
];

describe('switching status chips', () => {
  it.each(['list', 'spines', 'covers'] as const)('swaps the books after the transition in %s view', async (display) => {
    await render(<Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display={display} showStatusFilter />);
    // The bookcase packs its shelves once it knows how wide it is.
    await fireEvent(screen.root!, 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } });
    await waitFor(() => expect(screen.getByLabelText(/^Emma, Jane Austen/)).toBeOnTheScreen());

    await fireEvent.press(screen.getByRole('button', { name: /^Want to read, 1 book$/ }));

    // The chip lights up at once; the books change once the old ones have slid away.
    expect(screen.getByRole('button', { name: /^Want to read, 1 book$/ })).toBeSelected();
    await waitFor(() => expect(screen.queryByLabelText(/^Emma, Jane Austen/)).toBeNull());
    expect(screen.getByLabelText(/^Pride and Prejudice, Jane Austen/)).toBeOnTheScreen();
  });

  it('floats the empty message once an empty status has slid in', async () => {
    await render(<Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display="covers" showStatusFilter />);
    await fireEvent(screen.root!, 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } });
    expect(screen.queryByTestId('bookcase-empty')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: /^Finished, 0 books$/ }));

    await waitFor(() => expect(screen.getByTestId('bookcase-empty')).toBeOnTheScreen());
    expect(screen.queryByLabelText(/^Emma, Jane Austen/)).toBeNull();
    // The message fades in place rather than sliding, so no trace of it is left off to its side.
    const card = screen.getByTestId('bookcase-empty').children[0];
    expect(typeof card).not.toBe('string');
    if (typeof card !== 'string') expect(StyleSheet.flatten(card.props.style).transform).toBeUndefined();
  });

  it('shows only the last chip picked when they are tapped quickly', async () => {
    await render(<Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display="list" showStatusFilter />);

    await fireEvent.press(screen.getByRole('button', { name: /^Want to read, 1 book$/ }));
    await fireEvent.press(screen.getByRole('button', { name: /^Reading, 1 book$/ }));

    await waitFor(() => expect(screen.queryByLabelText(/^Pride and Prejudice, Jane Austen/)).toBeNull());
    expect(screen.getByLabelText(/^Emma, Jane Austen/)).toBeOnTheScreen();
  });
});
