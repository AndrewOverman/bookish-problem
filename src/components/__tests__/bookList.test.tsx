import { render, screen } from '@testing-library/react-native';

import { book, userBook } from '../../testing/fixtures';
import { Bookshelf } from '../bookshelf/Bookshelf';

const noop = () => {};

describe('list view', () => {
  it('shows each book with its cover, title, author, rating and tags', async () => {
    const items = [
      userBook({ id: 'copy-1', rating: 4, tags: ['signed', 'book club'] }),
      userBook({ id: 'copy-2', rating: null, tags: [], books: book({ id: 'book-2', title: 'Emma' }) }),
    ];
    await render(<Bookshelf items={items} loading={false} onRefresh={noop} emptyText="Empty" display="list" />);

    expect(screen.getByText('Pride and Prejudice')).toBeOnTheScreen();
    expect(screen.getAllByText('Jane Austen')).toHaveLength(2);
    expect(screen.getByText('signed')).toBeOnTheScreen();
    expect(screen.getByText('book club')).toBeOnTheScreen();
    // Four filled stars and one outline on the rated book; five placeholder outlines on the unrated one.
    expect(screen.getAllByText('star')).toHaveLength(4);
    expect(screen.getAllByText('star-outline')).toHaveLength(6);
    expect(screen.getByLabelText(/Emma, Jane Austen, Want to read$/)).toBeOnTheScreen();
  });

  it('shows the first three tags and a count for the rest', async () => {
    const tags = ['signed', 'book club', 'gift', 'reread', 'classic'];
    await render(<Bookshelf items={[userBook({ tags })]} loading={false} onRefresh={noop} emptyText="Empty" display="list" />);

    expect(screen.getByText('signed')).toBeOnTheScreen();
    expect(screen.getByText('book club')).toBeOnTheScreen();
    expect(screen.getByText('gift')).toBeOnTheScreen();
    expect(screen.queryByText('reread')).toBeNull();
    expect(screen.queryByText('classic')).toBeNull();
    expect(screen.getByText('+2')).toBeOnTheScreen();
    // Screen readers still hear every tag.
    expect(screen.getByLabelText(/Tags: signed, book club, gift, reread, classic$/)).toBeOnTheScreen();
  });

  it('shows no count when a book has exactly three tags', async () => {
    await render(
      <Bookshelf items={[userBook({ tags: ['a', 'b', 'c'] })]} loading={false} onRefresh={noop} emptyText="Empty" display="list" />,
    );
    expect(screen.getByText('c')).toBeOnTheScreen();
    expect(screen.queryByText(/^\+\d/)).toBeNull();
  });

  it('copes with copies saved before tags existed', async () => {
    const item = userBook({ tags: undefined });
    await render(<Bookshelf items={[item]} loading={false} onRefresh={noop} emptyText="Empty" display="list" />);
    expect(screen.getByText('Pride and Prejudice')).toBeOnTheScreen();
  });

  it('makes each row a button that names the book', async () => {
    await render(<Bookshelf items={[userBook({ rating: 5 })]} loading={false} onRefresh={noop} emptyText="Empty" display="list" />);
    expect(screen.getByRole('button', { name: /^Pride and Prejudice, Jane Austen, Want to read, 5 out of 5 stars$/ })).toBeOnTheScreen();
  });

  it('shows the empty message when there are no books', async () => {
    await render(<Bookshelf items={[]} loading={false} onRefresh={noop} emptyText="Nothing here yet" display="list" />);
    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
  });
});
