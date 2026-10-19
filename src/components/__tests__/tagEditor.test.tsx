import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TagEditor } from '../bookshelf/TagEditor';

async function setup(tags: string[], { onSave = jest.fn(() => Promise.resolve()), libraryTags = [] as string[][] } = {}) {
  return { onSave, view: await render(<TagEditor tags={tags} editable libraryTags={libraryTags} onSave={onSave} />) };
}

async function openComposer() {
  await fireEvent.press(screen.getByRole('button', { name: /^Add a tag$/ }));
  return screen.getByLabelText('New tag');
}

describe('TagEditor', () => {
  it('adds a typed tag on return and stays open for the next one', async () => {
    const { onSave } = await setup(['signed']);
    const input = await openComposer();
    await fireEvent.changeText(input, 'book club');
    await fireEvent(input, 'submitEditing');
    expect(onSave).toHaveBeenCalledWith(['signed', 'book club']);
    // On the book behind the sheet, and in the sheet's "On this book" list.
    expect(screen.getAllByText('book club')).toHaveLength(2);
    expect(screen.getByLabelText('New tag').props.value).toBe('');
  });

  it('turns commas into separate tags', async () => {
    const { onSave } = await setup([]);
    const input = await openComposer();
    await fireEvent.changeText(input, 'gift, signed,first');
    expect(onSave).toHaveBeenLastCalledWith(['gift', 'signed']);
    expect(screen.getByLabelText('New tag').props.value).toBe('first');
  });

  it('points out a duplicate instead of adding it', async () => {
    const { onSave } = await setup(['Signed']);
    const input = await openComposer();
    await fireEvent.changeText(input, 'signed');
    await fireEvent(input, 'submitEditing');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('“Signed” is already on this book.')).toBeOnTheScreen();
  });

  it('adds a suggestion from the collector’s other books in one tap', async () => {
    const { onSave } = await setup([], { libraryTags: [['to lend']] });
    expect(screen.queryByText('Your tags')).toBeNull();
    await openComposer();
    expect(screen.getByText('Your tags')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add tag to lend' }));
    expect(onSave).toHaveBeenCalledWith(['to lend']);
  });

  it('opens a sheet with starter ideas, closed again with Done', async () => {
    await setup([]);
    await openComposer();
    expect(screen.getByText('Add tags')).toBeOnTheScreen();
    expect(screen.getByText('Ideas')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add tag Signed' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Add tags')).toBeNull();
  });

  it('clears what was typed after picking a matching suggestion', async () => {
    const { onSave } = await setup([], { libraryTags: [['Classics']] });
    const input = await openComposer();
    await fireEvent.changeText(input, 'cla');
    expect(screen.getByText('Matching tags')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add tag Classics' }));
    expect(onSave).toHaveBeenCalledWith(['Classics']);
    expect(screen.getByLabelText('New tag').props.value).toBe('');
  });

  it('removes a tag and can undo it', async () => {
    const { onSave } = await setup(['a', 'b', 'c']);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove tag b' }));
    expect(onSave).toHaveBeenLastCalledWith(['a', 'c']);
    expect(screen.getByText('Removed “b”')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo removing b' }));
    expect(onSave).toHaveBeenLastCalledWith(['a', 'b', 'c']);
  });

  it('puts the tags back and explains when saving fails', async () => {
    const onSave = jest.fn(() => Promise.reject(new Error('Offline')));
    await setup(['signed'], { onSave });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove tag signed' }));
    await act(async () => {});
    expect(screen.getByText('signed')).toBeOnTheScreen();
    expect(screen.getByText('Couldn’t save tags. Offline')).toBeOnTheScreen();
  });

  it('hides the add button once a book has ten tags', async () => {
    await setup(Array.from({ length: 10 }, (_, i) => `t${i}`));
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
    expect(screen.getByText(/Remove one to add another/)).toBeOnTheScreen();
  });

  it('shows friends the tags without any way to change them', async () => {
    await render(<TagEditor tags={['signed']} editable={false} onSave={jest.fn()} />);
    expect(screen.getByLabelText('Tag signed')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the free plan’s limit with a way to Plus', async () => {
    await render(<TagEditor tags={['a', 'b', 'c']} editable maxTags={3} onSave={jest.fn()} />);
    expect(screen.getByLabelText('3 of 3 tags used')).toBeOnTheScreen();
    expect(screen.getByText(/The free plan allows 3 tags per book; Plus allows 10\./)).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'See Plus' })).toBeOnTheScreen();
  });

  it('keeps tags from Plus on a book after Plus ends', async () => {
    await render(<TagEditor tags={['a', 'b', 'c', 'd', 'e']} editable maxTags={3} onSave={jest.fn()} />);
    expect(screen.getByLabelText('5 of 5 tags used')).toBeOnTheScreen();
    expect(screen.getByText('e')).toBeOnTheScreen();
  });
});
