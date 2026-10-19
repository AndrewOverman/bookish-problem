import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { book, userBook } from '../../testing/fixtures';
import { Bookshelf } from '../bookshelf/Bookshelf';

const noop = () => {};
const items = [
  userBook({ id: 'c1', reading_status: 'read', books: book({ id: 'b1', title: 'Pride and Prejudice' }) }),
  userBook({ id: 'c2', reading_status: 'read', books: book({ id: 'b2', title: 'Emma' }) }),
  userBook({ id: 'c3', reading_status: 'reading', books: book({ id: 'b3', title: 'Dune', authors: ['Frank Herbert'] }) }),
];

const shelf = (display: 'list' | 'spines' = 'list') => (
  <Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display={display} showStatusFilter />
);

beforeEach(() => AsyncStorage.clear());

describe('searching and sorting a library', () => {
  it('filters as you type, and the chip counts follow the search', async () => {
    await render(shelf());
    await fireEvent.changeText(screen.getByLabelText('Search your books by title, author or tag'), 'austen');
    expect(screen.getByText('Emma')).toBeOnTheScreen();
    expect(screen.queryByText('Dune')).toBeNull();
    expect(screen.getByText('Finished (2)')).toBeOnTheScreen();
    expect(screen.getByText('Reading (0)')).toBeOnTheScreen();
  });

  it('says when nothing matches, and Clear brings every book back', async () => {
    await render(shelf());
    await fireEvent.changeText(screen.getByLabelText('Search your books by title, author or tag'), 'zzz');
    expect(screen.getByText('No books match “zzz”.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Clear search'));
    expect(screen.getByText('Dune')).toBeOnTheScreen();
  });

  it('sorts by the chosen order and remembers it on this device', async () => {
    await render(shelf());
    await fireEvent.press(screen.getByLabelText('Sort, Recently changed'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Title' }));
    const titles = screen.getAllByRole('button', { name: /Jane Austen|Frank Herbert/ }).map((b) => b.props.accessibilityLabel.split(',')[0]);
    expect(titles).toEqual(['Dune', 'Emma', 'Pride and Prejudice']);
    expect(await AsyncStorage.getItem('bookish.librarySort')).toBe('title');
  });

  it('searches the bookcase views too', async () => {
    await render(shelf('spines'));
    expect(screen.getByLabelText('Search your books by title, author or tag')).toBeOnTheScreen();
  });

  it('leaves libraries without status chips, like the wishlist, as they are', async () => {
    await render(<Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display="list" />);
    expect(screen.queryByLabelText('Search your books by title, author or tag')).toBeNull();
  });
});
