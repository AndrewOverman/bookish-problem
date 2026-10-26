import { isPublicPath, safeNext } from '../signInGate';

jest.mock('../supabase', () => ({ isSupabaseConfigured: true }));

describe('isPublicPath', () => {
  it('lets the sign-in page, email links and legal pages through', () => {
    expect(isPublicPath('/sign-in')).toBe(true);
    expect(isPublicPath('/auth/callback')).toBe(true);
    expect(isPublicPath('/legal/privacy')).toBe(true);
  });

  it('keeps everything else behind sign-in', () => {
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/friends')).toBe(false);
    expect(isPublicPath('/sign-in-help')).toBe(false);
    expect(isPublicPath('/invite/abc')).toBe(false);
  });
});

describe('safeNext', () => {
  it('accepts pages inside the app', () => {
    expect(safeNext('/invite/abc')).toBe('/invite/abc');
    expect(safeNext('/clubs')).toBe('/clubs');
  });

  it('ignores anything that would leave the app or loop back to sign-in', () => {
    expect(safeNext(undefined)).toBeNull();
    expect(safeNext(['/clubs'])).toBeNull();
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('/\\evil.example')).toBeNull();
    expect(safeNext('/sign-in')).toBeNull();
  });
});
