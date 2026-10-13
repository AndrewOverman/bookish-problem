import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { createCustomStatus, deleteCustomStatus, getCustomStatuses } from '../../lib/collection';
import { userBook } from '../../testing/fixtures';
import { StatusFilter } from '../StatusFilter';

jest.mock('../../lib/collection', () => ({
  getCustomStatuses: jest.fn(),
  createCustomStatus: jest.fn(),
  deleteCustomStatus: jest.fn(),
}));

const lentOut = { id: 'status-lent', user_id: 'user-alice', label: 'Lent out' };

const items = [
  userBook({ id: 'a', reading_status: 'reading' }),
  userBook({ id: 'b', reading_status: 'read' }),
  userBook({ id: 'c', reading_status: 'read' }),
  userBook({ id: 'd', reading_status: 'want_to_read' }),
  userBook({ id: 'e', reading_status: 'read', custom_status_id: lentOut.id, custom_status: lentOut }),
];

beforeEach(() => {
  jest.clearAllMocks();
  (getCustomStatuses as jest.Mock).mockResolvedValue([lentOut]);
});

async function setup(props: Partial<Parameters<typeof StatusFilter>[0]> = {}) {
  const onChange = jest.fn();
  const onStatusesChanged = jest.fn();
  const view = await render(
    <StatusFilter
      value="all"
      onChange={onChange}
      items={items}
      ownerId="user-alice"
      editable
      onStatusesChanged={onStatusesChanged}
      {...props}
    />,
  );
  await act(async () => {});
  return { onChange, onStatusesChanged, view };
}

describe('status filter', () => {
  it('shows the count next to every status, with 0 for statuses no book has', async () => {
    await setup();
    for (const label of ['All (5)', 'Reading (1)', 'Want to read (1)', 'Read (2)', 'Did not finish (0)', 'Lent out (1)']) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });

  it('counts a book on a status of your own there, not under its built-in status', async () => {
    await setup();
    // Book e is "read" underneath but shows as Lent out.
    expect(screen.getByText('Read (2)')).toBeOnTheScreen();
  });

  it('updates the counts when a book changes status', async () => {
    const { view } = await setup();
    await view.rerender(
      <StatusFilter value="all" onChange={jest.fn()} items={[...items.slice(1), userBook({ id: 'a', reading_status: 'read' })]} />,
    );
    expect(screen.getByText('Reading (0)')).toBeOnTheScreen();
    expect(screen.getByText('Read (3)')).toBeOnTheScreen();
  });

  it('picks a status when its chip is tapped', async () => {
    const { onChange } = await setup();
    await fireEvent.press(screen.getByText('Read (2)'));
    expect(onChange).toHaveBeenCalledWith('read');
    await fireEvent.press(screen.getByText('Lent out (1)'));
    expect(onChange).toHaveBeenCalledWith(lentOut.id);
  });

  it('adds a status of your own with the +', async () => {
    (createCustomStatus as jest.Mock).mockResolvedValue({ id: 'status-hold', user_id: 'user-alice', label: 'On hold' });
    const { onStatusesChanged } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a status' }));
    const input = screen.getByLabelText('New status name');
    await fireEvent.changeText(input, '  On   hold ');
    await act(async () => {
      await fireEvent(input, 'submitEditing');
    });
    expect(createCustomStatus).toHaveBeenCalledWith('On hold');
    expect(screen.getByText('On hold (0)')).toBeOnTheScreen();
    expect(screen.queryByLabelText('New status name')).toBeNull();
    expect(onStatusesChanged).toHaveBeenCalled();
  });

  it('won’t add a status that already exists', async () => {
    await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a status' }));
    const input = screen.getByLabelText('New status name');
    await fireEvent.changeText(input, 'reading');
    await act(async () => {
      await fireEvent(input, 'submitEditing');
    });
    expect(createCustomStatus).not.toHaveBeenCalled();
    expect(screen.getByText('“Reading” is already a status.')).toBeOnTheScreen();
  });

  it('deletes the selected status of your own after asking, and goes back to All', async () => {
    (deleteCustomStatus as jest.Mock).mockResolvedValue(undefined);
    const { onChange, onStatusesChanged } = await setup({ value: lentOut.id });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    expect(screen.getByText('Delete “Lent out”? Its books go back to their usual status.')).toBeOnTheScreen();
    await act(async () => {
      await fireEvent.press(screen.getByText('Delete'));
    });
    expect(deleteCustomStatus).toHaveBeenCalledWith(lentOut.id);
    expect(screen.queryByText(/Lent out \(/)).toBeNull();
    expect(onChange).toHaveBeenCalledWith('all');
    expect(onStatusesChanged).toHaveBeenCalled();
  });

  it('shows a friend’s statuses without any way to change them', async () => {
    await setup({ editable: false, value: lentOut.id });
    expect(screen.getByText('Lent out (1)')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add a status' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete status/ })).toBeNull();
  });
});
