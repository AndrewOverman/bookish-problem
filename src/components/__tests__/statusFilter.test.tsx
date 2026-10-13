import { fireEvent, render, screen } from '@testing-library/react-native';

import { countByStatus, StatusFilter } from '../StatusFilter';
import { userBook } from '../../testing/fixtures';

const items = [
  userBook({ id: 'a', reading_status: 'reading' }),
  userBook({ id: 'b', reading_status: 'read' }),
  userBook({ id: 'c', reading_status: 'read' }),
  userBook({ id: 'd', reading_status: 'want_to_read' }),
];

describe('status filter', () => {
  it('counts each status, with 0 for statuses no book has', () => {
    expect(countByStatus(items)).toEqual({ all: 4, reading: 1, want_to_read: 1, read: 2, did_not_finish: 0 });
  });

  it('shows the count next to every status, including All', async () => {
    await render(<StatusFilter value="all" onChange={jest.fn()} items={items} />);
    for (const label of ['All (4)', 'Reading (1)', 'Want to read (1)', 'Read (2)', 'Did not finish (0)']) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });

  it('updates the counts when a book changes status', async () => {
    const { rerender } = await render(<StatusFilter value="all" onChange={jest.fn()} items={items} />);
    await rerender(
      <StatusFilter value="all" onChange={jest.fn()} items={[...items.slice(1), userBook({ id: 'a', reading_status: 'read' })]} />,
    );
    expect(screen.getByText('Reading (0)')).toBeOnTheScreen();
    expect(screen.getByText('Read (3)')).toBeOnTheScreen();
  });

  it('picks a status when its chip is tapped', async () => {
    const onChange = jest.fn();
    await render(<StatusFilter value="all" onChange={onChange} items={items} />);
    fireEvent.press(screen.getByText('Read (2)'));
    expect(onChange).toHaveBeenCalledWith('read');
  });
});
