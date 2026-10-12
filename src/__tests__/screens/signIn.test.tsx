import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import SignInScreen from '../../app/sign-in';
import { supabase } from '../../lib/supabase';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('../../lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: jest.fn(), signUp: jest.fn() } },
  isSupabaseConfigured: true,
}));

const auth = supabase.auth as unknown as { signInWithPassword: jest.Mock; signUp: jest.Mock };
const session = { access_token: 't' };

beforeEach(() => jest.clearAllMocks());

async function fill(fields: Record<string, string>) {
  for (const [placeholder, value] of Object.entries(fields)) {
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder), value);
  }
}

describe('sign-in screen', () => {
  it('signs in with email and password and goes back', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'hunter22' });
    await fireEvent.press(screen.getByText('Sign in'));
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'alice@example.com', password: 'hunter22' });
    expect(router.back).toHaveBeenCalled();
  });

  it('shows the error and stays put when sign-in fails', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: 'Invalid login credentials' } });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'wrong' });
    await fireEvent.press(screen.getByText('Sign in'));
    expect(await screen.findByText('Invalid login credentials')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('hides the password as it is typed', async () => {
    await render(<SignInScreen />);
    expect(screen.getByPlaceholderText('Password').props.secureTextEntry).toBe(true);
  });

  it('signs up with a trimmed, lowercased username', async () => {
    auth.signUp.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('New here? Create an account'));
    expect(screen.getByText('Create your account')).toBeOnTheScreen();
    await fill({ Email: 'bob@example.com', Password: 'hunter22', 'Username (friends find you by this)': '  Bob_Reads ' });
    await fireEvent.press(screen.getByText('Sign up'));
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'bob@example.com',
      password: 'hunter22',
      options: { data: { username: 'bob_reads' } },
    });
    expect(router.back).toHaveBeenCalled();
  });

  it('asks the user to confirm their email when sign-up returns no session', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByText('New here? Create an account'));
    await fill({ Email: 'bob@example.com', Password: 'hunter22' });
    await fireEvent.press(screen.getByText('Sign up'));
    expect(await screen.findByText('Check your email to confirm your account, then sign in.')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('only asks for a username when signing up', async () => {
    await render(<SignInScreen />);
    expect(screen.queryByPlaceholderText('Username (friends find you by this)')).toBeNull();
    await fireEvent.press(screen.getByText('New here? Create an account'));
    expect(screen.getByPlaceholderText('Username (friends find you by this)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Have an account? Sign in'));
    expect(screen.queryByPlaceholderText('Username (friends find you by this)')).toBeNull();
  });
});
