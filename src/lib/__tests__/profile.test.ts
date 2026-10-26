import { createSupabaseMock } from '../../testing/supabaseMock';

import {
  authRedirectUrl,
  changeEmail,
  changePassword,
  removeAvatar,
  resetProfileCache,
  saveNames,
  sendPasswordReset,
  uploadAvatar,
  usernameProblem,
} from '../profile';
import type { Profile } from '../types';

const mock = createSupabaseMock();
const mockAuth = {
  updateUser: jest.fn(),
  signInWithPassword: jest.fn(),
  resetPasswordForEmail: jest.fn(),
};
const mockBucket = {
  upload: jest.fn(),
  remove: jest.fn(),
  getPublicUrl: jest.fn((path: string) => ({
    data: { publicUrl: `https://test.supabase.co/storage/v1/object/public/avatars/${path}` },
  })),
};
const mockStorage = { from: jest.fn(() => mockBucket) };
// Getters, because jest.mock is hoisted above the definitions.
jest.mock('../supabase', () => ({
  get supabase() {
    return { ...mock.client, auth: mockAuth, storage: mockStorage };
  },
  isSupabaseConfigured: true,
}));
jest.mock('expo-linking', () => ({
  createURL: (path: string, { queryParams }: { queryParams?: Record<string, string> } = {}) =>
    `bookishproblem://${path}${queryParams ? `?${new URLSearchParams(queryParams)}` : ''}`,
}));

const mockResize = jest.fn();
const mockSaveAsync = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: (size: unknown) => {
        mockResize(size);
        return { renderAsync: async () => ({ saveAsync: mockSaveAsync }) };
      },
    }),
  },
}));

const OLD_URL = 'https://test.supabase.co/storage/v1/object/public/avatars/u1/avatar-1.jpg';
const alice: Profile = { id: 'u1', username: 'alice', display_name: 'Alice', avatar_url: null };

beforeEach(() => {
  mock.reset();
  jest.clearAllMocks();
  resetProfileCache();
  mockBucket.upload.mockResolvedValue({ data: {}, error: null });
  mockBucket.remove.mockResolvedValue({ data: [], error: null });
  mockSaveAsync.mockResolvedValue({ uri: 'file:///small.jpg', base64: btoa('jpeg bytes') });
});

describe('usernameProblem', () => {
  it.each([
    ['ab', 'Usernames need at least 3 characters.'],
    ['a'.repeat(25), 'Usernames can be at most 24 characters.'],
    ['Bob', 'Use only lowercase letters, numbers and underscores.'],
    ['bob reads', 'Use only lowercase letters, numbers and underscores.'],
  ])('rejects %p', (name, problem) => {
    expect(usernameProblem(name)).toBe(problem);
  });

  it.each(['bob', 'book_worm_42', 'a'.repeat(24)])('accepts %p', (name) => {
    expect(usernameProblem(name)).toBeNull();
  });
});

describe('saveNames', () => {
  it('saves a trimmed, lowercased username and clears a blank name', async () => {
    const saved = await saveNames(alice, '  Alice_Reads ', '   ');
    const update = mock.queries('profiles')[0];
    expect(mock.arg(update, 'update')).toEqual({ username: 'alice_reads', display_name: null });
    expect(mock.arg(update, 'eq', 1)).toBe('u1');
    expect(saved).toEqual({ ...alice, username: 'alice_reads', display_name: null });
  });

  it('says when the username is taken', async () => {
    mock.respond('profiles', { error: { code: '23505', message: 'duplicate key' } });
    await expect(saveNames(alice, 'bob', '')).rejects.toThrow('That username is taken. Try another one.');
  });
});

describe('uploadAvatar', () => {
  it('shrinks the picture, uploads it to the user folder and saves its link', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1234);
    const saved = await uploadAvatar(alice, 'file:///picked.png');
    expect(mockResize).toHaveBeenCalledWith({ width: 512 });
    expect(mockSaveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.8, base64: true });
    expect(mockStorage.from).toHaveBeenCalledWith('avatars');
    const [path, bytes, options] = mockBucket.upload.mock.calls[0];
    expect(path).toBe('u1/avatar-1234.jpg');
    expect(new TextDecoder().decode(bytes)).toBe('jpeg bytes');
    expect(options).toEqual({ contentType: 'image/jpeg', upsert: true });
    const url = 'https://test.supabase.co/storage/v1/object/public/avatars/u1/avatar-1234.jpg';
    expect(mock.arg(mock.queries('profiles')[0], 'update')).toEqual({ avatar_url: url });
    expect(saved.avatar_url).toBe(url);
    expect(mockBucket.remove).not.toHaveBeenCalled();
  });

  it('deletes the previous picture once the new one is saved', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(5678);
    await uploadAvatar({ ...alice, avatar_url: OLD_URL }, 'file:///picked.png');
    expect(mockBucket.remove).toHaveBeenCalledWith(['u1/avatar-1.jpg']);
  });

  it('removes the uploaded file if the profile cannot be updated', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(9);
    mock.respond('profiles', { error: { message: 'violates check constraint' } });
    await expect(uploadAvatar({ ...alice, avatar_url: OLD_URL }, 'file:///p.png')).rejects.toThrow('violates check constraint');
    expect(mockBucket.remove).toHaveBeenCalledWith(['u1/avatar-9.jpg']);
    expect(mockBucket.remove).not.toHaveBeenCalledWith(['u1/avatar-1.jpg']);
  });

  it('stops when the upload fails', async () => {
    mockBucket.upload.mockResolvedValue({ data: null, error: { message: 'The object exceeded the maximum allowed size' } });
    await expect(uploadAvatar(alice, 'file:///p.png')).rejects.toThrow('maximum allowed size');
    expect(mock.queries('profiles')).toHaveLength(0);
  });
});

describe('removeAvatar', () => {
  it('clears the link and deletes the file', async () => {
    const saved = await removeAvatar({ ...alice, avatar_url: OLD_URL });
    expect(mock.arg(mock.queries('profiles')[0], 'update')).toEqual({ avatar_url: null });
    expect(mockBucket.remove).toHaveBeenCalledWith(['u1/avatar-1.jpg']);
    expect(saved.avatar_url).toBeNull();
  });

  it('leaves pictures stored elsewhere alone', async () => {
    await removeAvatar({ ...alice, avatar_url: 'https://example.com/me.jpg' });
    expect(mockBucket.remove).not.toHaveBeenCalled();
  });
});

describe('email and password', () => {
  it('links email changes and resets back to the auth callback screen', () => {
    expect(authRedirectUrl('email-change')).toBe('bookishproblem://auth/callback?flow=email-change');
    expect(authRedirectUrl('recovery')).toBe('bookishproblem://auth/callback?flow=recovery');
  });

  it('starts an email change with a link back into the app', async () => {
    mockAuth.updateUser.mockResolvedValue({ error: null });
    await changeEmail('  new@example.com ');
    expect(mockAuth.updateUser).toHaveBeenCalledWith(
      { email: 'new@example.com' },
      { emailRedirectTo: 'bookishproblem://auth/callback?flow=email-change' },
    );
  });

  it('explains when another account has the email', async () => {
    mockAuth.updateUser.mockResolvedValue({ error: { code: 'email_exists', message: 'exists' } });
    await expect(changeEmail('bob@example.com')).rejects.toThrow('Another account already uses that email.');
  });

  it('checks the current password before setting a new one', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: null });
    mockAuth.updateUser.mockResolvedValue({ error: null });
    await changePassword('alice@example.com', 'old-secret', 'new-secret', 'captcha-token');
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'old-secret',
      options: { captchaToken: 'captcha-token' },
    });
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'new-secret' });
  });

  it('keeps the old password when the current one is wrong', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    await expect(changePassword('alice@example.com', 'nope', 'new-secret')).rejects.toThrow('Your current password isn’t right.');
    expect(mockAuth.updateUser).not.toHaveBeenCalled();
  });

  it('sends a reset email that opens the new-password screen', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await sendPasswordReset(' alice@example.com ');
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith('alice@example.com', {
      redirectTo: 'bookishproblem://auth/callback?flow=recovery',
    });
  });

  it('says to wait when too many emails were sent', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: { status: 429, message: 'rate limited' } });
    await expect(sendPasswordReset('alice@example.com')).rejects.toThrow('Too many emails sent.');
  });
});
