import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Toast, TOAST_MS } from '../Toast';

describe('toast', () => {
  it('goes away by itself after a few seconds', async () => {
    jest.useFakeTimers();
    const onDismiss = jest.fn();
    await render(<Toast message={{ text: 'Added to your library' }} onDismiss={onDismiss} />);
    expect(screen.getByText('Added to your library')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(TOAST_MS));
    expect(onDismiss).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('runs an action and closes', async () => {
    const onDismiss = jest.fn();
    const undo = jest.fn();
    await render(<Toast message={{ text: 'Added', actions: [{ label: 'Undo', onPress: undo }] }} onDismiss={onDismiss} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalled();
  });

  it('draws nothing without a message', async () => {
    await render(<Toast message={null} onDismiss={jest.fn()} />);
    expect(screen.toJSON()).toBeNull();
  });
});
