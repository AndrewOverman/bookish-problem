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
});
