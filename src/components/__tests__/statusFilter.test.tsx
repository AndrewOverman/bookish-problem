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
    for (const label of ['All (5)', 'Reading (1)', 'Want to read (1)', 'Finished (2)', 'Did not finish (0)', 'Lent out (1)']) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });

  it('counts a book on a status of your own there, not under its built-in status', async () => {
    await setup();
    // Book e is "read" underneath but shows as Lent out.
    expect(screen.getByText('Finished (2)')).toBeOnTheScreen();
  });

  it('updates the counts when a book changes status', async () => {
    const { view } = await setup();
    await view.rerender(
      <StatusFilter value="all" onChange={jest.fn()} items={[...items.slice(1), userBook({ id: 'a', reading_status: 'read' })]} />,
    );
    expect(screen.getByText('Reading (0)')).toBeOnTheScreen();
    expect(screen.getByText('Finished (3)')).toBeOnTheScreen();
  });

  it('picks a status when its chip is tapped', async () => {
    const { onChange } = await setup();
    await fireEvent.press(screen.getByText('Finished (2)'));
    // With All picked, every other chip is to its right.
    expect(onChange).toHaveBeenCalledWith('read', 1);
    await fireEvent.press(screen.getByText('Lent out (1)'));
    expect(onChange).toHaveBeenCalledWith(lentOut.id, 1);
  });

  it('adds a status of your own with the +', async () => {
    // An empty bar has room for one of your own.
    (getCustomStatuses as jest.Mock).mockResolvedValue([]);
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
    // That fills the bar, so the + turns off.
    expect(screen.getByRole('button', { name: 'Add a status' })).toBeDisabled();
  });

  it('won’t add a status that already exists', async () => {
    // An empty bar has room for one of your own.
    (getCustomStatuses as jest.Mock).mockResolvedValue([]);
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

  it('deletes the selected status of your own after confirming in a dialog, and goes back to All', async () => {
    (deleteCustomStatus as jest.Mock).mockResolvedValue(undefined);
    const { onChange, onStatusesChanged } = await setup({ value: lentOut.id });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    expect(screen.getByText('Delete “Lent out”?')).toBeOnTheScreen();
    expect(screen.getByText('1 book goes back to its usual status.')).toBeOnTheScreen();
    expect(deleteCustomStatus).not.toHaveBeenCalled();
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    });
    expect(deleteCustomStatus).toHaveBeenCalledWith(lentOut.id);
    expect(screen.queryByText(/Lent out \(/)).toBeNull();
    expect(screen.queryByText('Delete “Lent out”?')).toBeNull();
    expect(onChange).toHaveBeenCalledWith('all');
    expect(onStatusesChanged).toHaveBeenCalled();
  });

  it('says how many books move back when a status has several', async () => {
    const lent = (id: string) => userBook({ id, reading_status: 'read', custom_status_id: lentOut.id, custom_status: lentOut });
    await setup({ value: lentOut.id, items: [...items, lent('f'), lent('g')] });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    expect(screen.getByText('3 books go back to their usual status.')).toBeOnTheScreen();
  });

  it('says so when no book has the status being deleted', async () => {
    await setup({ value: lentOut.id, items: items.slice(0, 4) });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    expect(screen.getByText('No books have this status.')).toBeOnTheScreen();
  });

  it('keeps the status when the delete is cancelled', async () => {
    await setup({ value: lentOut.id });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    expect(screen.queryByText('Delete “Lent out”?')).toBeNull();
    expect(deleteCustomStatus).not.toHaveBeenCalled();
    expect(screen.getByText('Lent out (1)')).toBeOnTheScreen();
  });

  it('keeps the dialog open with the error when the delete fails', async () => {
    (deleteCustomStatus as jest.Mock).mockRejectedValue(new Error('offline'));
    await setup({ value: lentOut.id });
    await fireEvent.press(screen.getByRole('button', { name: 'Delete status Lent out' }));
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    });
    expect(screen.getByText('Couldn’t delete the status. offline')).toBeOnTheScreen();
    expect(screen.getByText('Delete “Lent out”?')).toBeOnTheScreen();
  });

  it('stops names at 25 characters and highlights the limit', async () => {
    // An empty bar has room for one of your own.
    (getCustomStatuses as jest.Mock).mockResolvedValue([]);
    await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a status' }));
    const input = screen.getByLabelText('New status name');
    expect(input.props.maxLength).toBe(25);
    await fireEvent.changeText(input, 'x'.repeat(19));
    expect(screen.queryByText(/\/25$/)).toBeNull();
    await fireEvent.changeText(input, 'x'.repeat(20));
    expect(screen.getByText('20/25')).toBeOnTheScreen();
    // A longer paste is cut to the limit.
    await fireEvent.changeText(input, 'y'.repeat(40));
    expect(screen.getByLabelText('New status name').props.value).toBe('y'.repeat(25));
    expect(screen.getByText('25/25')).toBeOnTheScreen();
    expect(screen.getByText('That’s the 25-character limit.')).toBeOnTheScreen();
  });

  it('can’t save a name that is already a status', async () => {
    // An empty bar has room for one of your own.
    (getCustomStatuses as jest.Mock).mockResolvedValue([]);
    await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a status' }));
    await fireEvent.changeText(screen.getByLabelText('New status name'), 'want TO read');
    expect(screen.getByText('“Want to read” is already a status.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save status' })).toBeDisabled();
    await act(async () => {
      await fireEvent(screen.getByLabelText('New status name'), 'submitEditing');
    });
    expect(createCustomStatus).not.toHaveBeenCalled();
  });

  it('turns off the + once the bar has 6 chips', async () => {
    (getCustomStatuses as jest.Mock).mockResolvedValue([lentOut]);
    await setup();
    expect(screen.getAllByRole('button', { name: /books?$/ })).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Add a status' })).toBeDisabled();
    expect(
      screen.getByText(
        'Your library can show up to 6 statuses, including All and the built-in ones, so you can have 1 status of your own. Delete one of yours to add another.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a status' }));
    expect(screen.queryByLabelText('New status name')).toBeNull();
  });

  it('shows a friend’s statuses without any way to change them', async () => {
    await setup({ editable: false, value: lentOut.id });
    expect(screen.getByText('Lent out (1)')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add a status' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete status/ })).toBeNull();
  });
});
