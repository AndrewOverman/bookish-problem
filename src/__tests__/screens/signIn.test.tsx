import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import SignInScreen from '../../app/sign-in';
import { supabase } from '../../lib/supabase';

// The human check passes at once, with a token the calls below should carry.
const mockGetToken = jest.fn();
jest.mock('../../components/Captcha', () => {
  const { forwardRef, useImperativeHandle } = require('react');
  return {
    Captcha: forwardRef(function Captcha(_props: object, ref: unknown) {
      useImperativeHandle(ref, () => ({ getToken: () => mockGetToken() }));
      return null;
    }),
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('expo-linking', () => ({
  createURL: (path: string, { queryParams }: { queryParams?: Record<string, string> } = {}) =>
    `bookishproblem://${path}${queryParams ? `?${new URLSearchParams(queryParams)}` : ''}`,
}));
jest.mock('../../lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: jest.fn(), signUp: jest.fn(), resend: jest.fn(), resetPasswordForEmail: jest.fn() } },
  isSupabaseConfigured: true,
}));

const auth = supabase.auth as unknown as {
  signInWithPassword: jest.Mock;
  signUp: jest.Mock;
  resend: jest.Mock;
  resetPasswordForEmail: jest.Mock;
};
const session = { access_token: 't' };

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({});
  mockGetToken.mockResolvedValue('captcha-token');
});

async function fill(fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    await fireEvent.changeText(screen.getByLabelText(label), value);
  }
}

const submitButton = (name: string) => screen.getByRole('button', { name });

describe('sign-in screen', () => {
  it('signs in with email and password and goes back', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'hunter22' });
    await fireEvent.press(submitButton('Sign in'));
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'hunter22',
      options: { captchaToken: 'captcha-token' },
    });
    expect(router.back).toHaveBeenCalled();
  });

  it('goes on to the page the visitor asked for after signing in', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ next: '/invite/abc' });
    auth.signInWithPassword.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'hunter22' });
    await fireEvent.press(submitButton('Sign in'));
    expect(router.replace).toHaveBeenCalledWith('/invite/abc');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('shows the error and stays put when sign-in fails', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: 'Invalid login credentials' } });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'wrong' });
    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText('Invalid login credentials')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('clears the sign-in error when an input is focused again', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: 'Invalid login credentials' } });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'wrong' });
    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText('Invalid login credentials')).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Password'), 'focus');
    expect(screen.queryByText('Invalid login credentials')).toBeNull();

    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText('Invalid login credentials')).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Email'), 'focus');
    expect(screen.queryByText('Invalid login credentials')).toBeNull();
  });

  it('clears the sign-in error when switching to Create account', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: 'Invalid login credentials' } });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'wrong' });
    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText('Invalid login credentials')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.queryByText('Invalid login credentials')).toBeNull();
  });

  it('clears a create-account error when switching back to Sign in or focusing the username', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: { message: 'Database error saving new user' } });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    await fill({ Email: 'bob@example.com', Password: 'hunter22', Username: 'bob' });
    await fireEvent.press(submitButton('Create account'));
    expect(await screen.findByText(/That username is taken/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Username'), 'focus');
    expect(screen.queryByText(/That username is taken/)).toBeNull();

    await fireEvent.press(submitButton('Create account'));
    expect(await screen.findByText(/That username is taken/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Sign in' }));
    expect(screen.queryByText(/That username is taken/)).toBeNull();
  });

  it('clears the forgot-password prompt once the email field is focused', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByText(/Enter your email above/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Email'), 'focus');
    expect(screen.queryByText(/Enter your email above/)).toBeNull();
  });

  it('keeps the reset-link note when focusing an input, but not after switching tabs', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com' });
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(await screen.findByText(/Sent a reset link/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Email'), 'focus');
    expect(screen.getByText(/Sent a reset link/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.queryByText(/Sent a reset link/)).toBeNull();
  });

  it('emails a password reset link to the typed email', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByText(/Enter your email above/)).toBeOnTheScreen();
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();

    await fill({ Email: 'alice@example.com' });
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('alice@example.com', {
      redirectTo: 'bookishproblem://auth/callback?flow=recovery',
      captchaToken: 'captcha-token',
    });
    expect(await screen.findByText(/Sent a reset link to alice@example.com/)).toBeOnTheScreen();
  });

  it("doesn't sign in until the human check is done", async () => {
    mockGetToken.mockRejectedValueOnce(new Error('Finish the quick “are you human” check to carry on.'));
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'hunter22' });
    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText(/are you human/)).toBeOnTheScreen();
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('hides the password as it is typed', async () => {
    await render(<SignInScreen />);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
  });

  it('signs up with a trimmed, lowercased username and a link back into the app', async () => {
    auth.signUp.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.getByText('Start your collection')).toBeOnTheScreen();
    await fill({ Email: 'bob@example.com', Password: 'hunter22', Username: '  Bob_Reads ' });
    await fireEvent.press(submitButton('Create account'));
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'bob@example.com',
      password: 'hunter22',
      options: { data: { username: 'bob_reads' }, emailRedirectTo: 'bookishproblem://auth/callback', captchaToken: 'captcha-token' },
    });
    expect(router.back).toHaveBeenCalled();
  });

  it('asks the user to check their email when sign-up returns no session, and can resend it', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    auth.resend.mockResolvedValue({ error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    await fill({ Email: 'bob@example.com', Password: 'hunter22' });
    await fireEvent.press(submitButton('Create account'));
    expect(await screen.findByText('Check your email')).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.press(submitButton('Resend confirmation email'));
    expect(auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'bob@example.com',
      options: { emailRedirectTo: 'bookishproblem://auth/callback', captchaToken: 'captcha-token' },
    });
    expect(await screen.findByText('Sent a new confirmation email to bob@example.com.')).toBeOnTheScreen();
  });

  it('offers to resend instead of showing a raw error when the email is not confirmed', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'Email not confirmed', code: 'email_not_confirmed' },
    });
    await render(<SignInScreen />);
    await fill({ Email: 'alice@example.com', Password: 'hunter22' });
    await fireEvent.press(submitButton('Sign in'));
    expect(await screen.findByText('Confirm your email first')).toBeOnTheScreen();
    expect(screen.queryByText('Email not confirmed')).toBeNull();
    expect(submitButton('Resend confirmation email')).toBeOnTheScreen();
  });

  it('leaves a blank username out, so the account gets a generated one', async () => {
    auth.signUp.mockResolvedValue({ data: { session }, error: null });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    await fill({ Email: 'bob@example.com', Password: 'hunter22', Username: '   ' });
    await fireEvent.press(submitButton('Create account'));
    expect(auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ data: {} }) }));
  });

  it('checks the username before signing up', async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    await fill({ Email: 'bob@example.com', Password: 'hunter22', Username: 'bob reads' });
    expect(screen.getAllByText('Use only lowercase letters, numbers and underscores.').length).toBeGreaterThan(0);
    await fireEvent.press(submitButton('Create account'));
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('explains a taken username instead of a database error', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: { message: 'Database error saving new user' } });
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    await fill({ Email: 'bob@example.com', Password: 'hunter22', Username: 'bob' });
    await fireEvent.press(submitButton('Create account'));
    expect(await screen.findByText(/That username is taken/)).toBeOnTheScreen();
    expect(screen.queryByText('Database error saving new user')).toBeNull();
  });

  it('only asks for a username when signing up', async () => {
    await render(<SignInScreen />);
    expect(screen.queryByLabelText('Username')).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.getByLabelText('Username')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Sign in' }));
    expect(screen.queryByLabelText('Username')).toBeNull();
  });
});
