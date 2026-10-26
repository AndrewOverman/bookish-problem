import { render } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';
import { useNetworkState } from 'expo-network';

import { SignInGate } from '../SignInGate';

let mockAuth: { session: object | null; loading: boolean } = { session: null, loading: false };

jest.mock('../../lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  usePathname: jest.fn(() => '/'),
  useRootNavigationState: () => ({ key: 'root' }),
}));

const network = useNetworkState as jest.Mock;
const pathname = usePathname as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { session: null, loading: false };
});

describe('SignInGate', () => {
  it('sends a signed-out visitor who is online to sign in', async () => {
    await render(<SignInGate />);
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/sign-in', params: {} });
  });

  it('remembers the page they asked for', async () => {
    pathname.mockReturnValue('/invite/abc');
    await render(<SignInGate />);
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/sign-in', params: { next: '/invite/abc' } });
  });

  it('leaves signed-in users alone', async () => {
    mockAuth = { session: { user: { id: 'me' } }, loading: false };
    await render(<SignInGate />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits while the saved session is still loading', async () => {
    mockAuth = { session: null, loading: true };
    await render(<SignInGate />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('leaves the app as it is offline', async () => {
    network.mockReturnValue({ type: 'NONE', isConnected: false, isInternetReachable: false });
    await render(<SignInGate />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits until the connection is known', async () => {
    network.mockReturnValue({});
    await render(<SignInGate />);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('lets anyone open the sign-in page, email links and the terms', async () => {
    network.mockReturnValue({ type: 'WIFI', isConnected: true, isInternetReachable: true });
    for (const path of ['/sign-in', '/auth/callback', '/legal/terms']) {
      pathname.mockReturnValue(path);
      await render(<SignInGate />);
    }
    expect(router.replace).not.toHaveBeenCalled();
  });
});
