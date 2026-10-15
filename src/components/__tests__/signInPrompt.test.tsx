import { render, screen } from '@testing-library/react-native';

import { SignInPrompt } from '../SignInPrompt';

const mockAuth = { session: null, loading: true };
jest.mock('../../lib/auth', () => ({ useAuth: () => mockAuth }));
jest.mock('../../lib/supabase', () => ({ isSupabaseConfigured: true }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useNavigation: () => ({ setOptions: jest.fn() }) }));

describe('SignInPrompt', () => {
  it('waits for the saved session before asking to sign in', async () => {
    mockAuth.loading = true;
    await render(<SignInPrompt what="your library" title="Library" />);
    expect(screen.queryByText('Sign in to see your library')).toBeNull();
  });

  it('asks to sign in once it knows nobody is signed in', async () => {
    mockAuth.loading = false;
    await render(<SignInPrompt what="your library" title="Library" />);
    expect(screen.getByText('Sign in to see your library')).toBeOnTheScreen();
  });
});
