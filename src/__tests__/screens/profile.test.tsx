import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import ProfileScreen from '../../app/(tabs)/profile';
import * as profileLib from '../../lib/profile';
import { createSupabaseMock } from '../../testing/supabaseMock';

const mock = createSupabaseMock();
jest.mock('../../lib/supabase', () => ({
  get supabase() {
    return mock.client;
  },
  isSupabaseConfigured: true,
}));
jest.mock('../../lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: 'alice@example.com' } },
    loading: false,
  }),
}));
// The screen sets its own header (via PageHeader), so it only needs a navigation object to talk to.
// The human check passes at once, with a token the calls below should carry.
jest.mock('../../components/Captcha', () => {
  const { forwardRef, useImperativeHandle } = require('react');
  return {
    Captcha: forwardRef(function Captcha(_props: object, ref: unknown) {
      useImperativeHandle(ref, () => ({ getToken: () => Promise.resolve('captcha-token') }));
      return null;
    }),
  };
});
jest.mock('expo-router', () => ({ useNavigation: () => ({ setOptions: jest.fn() }) }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `bookishproblem://${path}` }));
jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: {} }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const alice = { id: 'u1', username: 'alice', display_name: 'Alice', avatar_url: null };

beforeEach(() => {
  mock.reset();
  jest.restoreAllMocks();
  profileLib.resetProfileCache();
  mock.respond('profiles', { data: alice });
});

async function open() {
  await render(<ProfileScreen />);
  await screen.findByDisplayValue('alice');
}

const button = (name: string) => screen.getByRole('button', { name });

describe('profile screen', () => {
  it('shows the current name, username and email', async () => {
    await open();
    expect(screen.getByDisplayValue('Alice')).toBeOnTheScreen();
    expect(screen.getByText('alice@example.com')).toBeOnTheScreen();
    expect(screen.getByTestId('avatar-letter')).toHaveTextContent('A');
    expect(button('Add a picture')).toBeOnTheScreen();
  });

  it('only allows saving a changed, valid username', async () => {
    await open();
    expect(button('Save')).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Username'), 'Not valid!');
    expect(screen.getByText('Use only lowercase letters, numbers and underscores.')).toBeOnTheScreen();
    expect(button('Save')).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Username'), 'Alice_Reads');
    expect(button('Save')).toBeEnabled();
  });

  it('saves a new username and name', async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText('Username'), 'alice_reads');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Alice A.');
    await fireEvent.press(button('Save'));
    expect(await screen.findByText('Saved.')).toBeOnTheScreen();
    const update = mock.queries('profiles').find((q) => q.calls.some((c) => c[0] === 'update'));
    expect(mock.arg(update, 'update')).toEqual({ username: 'alice_reads', display_name: 'Alice A.' });
  });

  it('says when the username is taken', async () => {
    await open();
    mock.respond('profiles', { error: { code: '23505', message: 'duplicate key' } });
    await fireEvent.changeText(screen.getByLabelText('Username'), 'bob');
    await fireEvent.press(button('Save'));
    expect(await screen.findByText('That username is taken. Try another one.')).toBeOnTheScreen();
  });

  it('starts an email change and says where to look', async () => {
    const changeEmail = jest.spyOn(profileLib, 'changeEmail').mockResolvedValue();
    await open();
    expect(button('Change email')).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('New email'), 'new@example.com');
    await fireEvent.press(button('Change email'));
    expect(changeEmail).toHaveBeenCalledWith('new@example.com');
    expect(await screen.findByText(/Check new@example.com for a link/)).toBeOnTheScreen();
  });

  it('needs the current password and a matching new one', async () => {
    const changePassword = jest.spyOn(profileLib, 'changePassword').mockResolvedValue();
    await open();
    await fireEvent.changeText(screen.getByLabelText('Current password'), 'old-secret');
    await fireEvent.changeText(screen.getByLabelText('New password'), 'new-secret');
    await fireEvent.changeText(screen.getByLabelText('Confirm new password'), 'new-secrex');
    expect(screen.getByText('The passwords don’t match.')).toBeOnTheScreen();
    expect(button('Change password')).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Confirm new password'), 'new-secret');
    await fireEvent.press(button('Change password'));
    expect(changePassword).toHaveBeenCalledWith('alice@example.com', 'old-secret', 'new-secret', 'captcha-token');
    expect(await screen.findByText('Password changed.')).toBeOnTheScreen();
  });

  it('can email a reset link instead', async () => {
    const sendPasswordReset = jest.spyOn(profileLib, 'sendPasswordReset').mockResolvedValue();
    await open();
    await fireEvent.press(button('Send reset email'));
    expect(sendPasswordReset).toHaveBeenCalledWith('alice@example.com', 'captcha-token');
    expect(await screen.findByText(/Sent a reset link to alice@example.com/)).toBeOnTheScreen();
  });

  it('uploads a picked picture', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///me.jpg' }],
    });
    const upload = jest
      .spyOn(profileLib, 'uploadAvatar')
      .mockResolvedValue({ ...alice, avatar_url: 'https://test.supabase.co/a.jpg' });
    await open();
    await fireEvent.press(button('Add a picture'));
    expect(await screen.findByText('Picture updated.')).toBeOnTheScreen();
    expect(upload).toHaveBeenCalledWith(alice, 'file:///me.jpg');
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1] }),
    );
  });

  it('does nothing when picking is cancelled', async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({ canceled: true, assets: null });
    const upload = jest.spyOn(profileLib, 'uploadAvatar');
    await open();
    await fireEvent.press(button('Add a picture'));
    expect(upload).not.toHaveBeenCalled();
  });
});
