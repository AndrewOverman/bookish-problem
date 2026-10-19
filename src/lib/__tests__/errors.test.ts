import { friendlyError } from '../errors';

const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

describe('friendlyError', () => {
  it('explains being offline', () => {
    expect(friendlyError(new TypeError('Failed to fetch'))).toBe('You seem to be offline. Check your connection and try again.');
    expect(friendlyError(new TypeError('Network request failed'))).toMatch(/offline/);
  });

  it('explains an expired sign-in', () => {
    expect(friendlyError(dbError('PGRST301', 'JWT expired'))).toBe('You’ve been signed out. Sign in again to continue.');
  });

  it('hides access rule wording', () => {
    expect(friendlyError(dbError('42501', 'new row violates row-level security policy for table "user_books"'))).toBe(
      'You’re not allowed to do that.',
    );
  });

  it('says when a database update is still missing', () => {
    expect(friendlyError(dbError('PGRST205', "Could not find the table 'public.friend_activity'"))).toBe(
      'This isn’t available yet. Please try again later.',
    );
  });

  it('falls back for any other database error', () => {
    expect(friendlyError(dbError('22P02', 'invalid input syntax for type uuid'))).toBe('Something went wrong. Please try again.');
    expect(friendlyError(dbError('22P02', 'x'), "Couldn't save.")).toBe("Couldn't save.");
  });

  it("keeps the app's own messages", () => {
    expect(friendlyError(new Error('That username is taken.'))).toBe('That username is taken.');
    expect(friendlyError('Plain text')).toBe('Plain text');
  });
});
