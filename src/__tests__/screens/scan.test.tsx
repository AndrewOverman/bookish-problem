import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';

import ScanScreen, { READ_FLASH_MS } from '../../app/(tabs)/scan';

let mockGranted = false;
let mockCamera: { enableTorch?: boolean; onBarcodeScanned?: (r: { data: string }) => void } = {};

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn() },
    Redirect: () => null,
    Link: ({ children }: { children: React.ReactNode }) => children,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('expo-camera', () => ({
  CameraView: (props: typeof mockCamera) => {
    mockCamera = props;
    return null;
  },
  useCameraPermissions: () => [{ granted: mockGranted, canAskAgain: true }, jest.fn()],
}));
jest.mock('../../lib/barcodeWasm', () => ({}));
jest.mock('../../components/nav/navItems', () => ({ useNavLayout: () => 'phone' }));

describe('scan screen, typed ISBN', () => {
  it('offers an X once nine digits of an ISBN-10 are typed, and looks it up', async () => {
    await render(<ScanScreen />);
    const box = screen.getByPlaceholderText('978…');
    await fireEvent.changeText(box, '12345678');
    expect(screen.queryByText('Add X to the end')).toBeNull();
    await fireEvent.changeText(box, '043942089');
    await fireEvent.press(screen.getByText('Add X to the end'));
    expect(screen.queryByText('Add X to the end')).toBeNull();
    await fireEvent.press(screen.getByText('Look up'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/book/[isbn]', params: { isbn: '9780439420891', from: 'scan' } });
  });

  it('looks up a typed ISBN-13 as soon as it is complete, since the number pad has no Return key', async () => {
    (router.push as jest.Mock).mockClear();
    await render(<ScanScreen />);
    const box = screen.getByPlaceholderText('978…');
    await fireEvent.changeText(box, '978014143951');
    expect(router.push).not.toHaveBeenCalled();
    await fireEvent.changeText(box, '978-0141439518');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/book/[isbn]', params: { isbn: '9780141439518', from: 'scan' } });
  });

  it('waits for Look up on ten digits, which could be the start of an ISBN-13', async () => {
    (router.push as jest.Mock).mockClear();
    await render(<ScanScreen />);
    await fireEvent.changeText(screen.getByPlaceholderText('978…'), '9780141439');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('keeps taps on its buttons working while the keyboard is up', async () => {
    await render(<ScanScreen />);
    const scroll = screen.getByTestId('scan-page');
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
  });
});

describe('scan screen, camera', () => {
  beforeEach(() => {
    mockGranted = true;
    mockCamera = {};
    (router.push as jest.Mock).mockClear();
  });
  afterEach(() => {
    mockGranted = false;
  });

  it('shows where to hold the barcode, and turns the box green when one reads before opening the book', async () => {
    jest.useFakeTimers();
    await render(<ScanScreen />);
    expect(screen.getByText('Line up the barcode inside the box')).toBeOnTheScreen();
    await act(() => mockCamera.onBarcodeScanned?.({ data: '9780141439518' }));
    expect(screen.getByText('Got it')).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('scan-guide').props.style).borderColor).toBe('#4CAF50');
    expect(router.push).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(READ_FLASH_MS));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/book/[isbn]', params: { isbn: '9780141439518', from: 'scan' } });
    jest.useRealTimers();
  });

  it('turns the torch on and off', async () => {
    await render(<ScanScreen />);
    const torch = screen.getByRole('switch', { name: 'Torch' });
    await fireEvent.press(torch);
    expect(mockCamera.enableTorch).toBe(true);
    await fireEvent.press(torch);
    expect(mockCamera.enableTorch).toBe(false);
  });
});
