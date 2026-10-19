import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ScanScreen from '../../app/(tabs)/scan';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  Redirect: () => null,
  Link: ({ children }: { children: React.ReactNode }) => children,
  useFocusEffect: jest.fn(),
}));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false, canAskAgain: true }, jest.fn()],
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
