import { completeConfirmation } from '../emailConfirmation';
import { supabase } from '../supabase';

jest.mock('../supabase', () => ({
  supabase: { auth: { exchangeCodeForSession: jest.fn(), setSession: jest.fn(), getSession: jest.fn() } },
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;

beforeEach(() => jest.clearAllMocks());

describe('completeConfirmation', () => {
  it('signs in with the one-time code from the email', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    await expect(completeConfirmation('bookishproblem://auth/callback?code=abc')).resolves.toEqual({ ok: true });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  it('trades each code only once, even if asked twice', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    await Promise.all([completeConfirmation('x://auth/callback?code=twice'), completeConfirmation('x://auth/callback?code=twice')]);
    expect(auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('says to open the link on the device that asked for it', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: 'pkce_code_verifier_not_found', message: 'PKCE code verifier not found' } });
    await expect(completeConfirmation('x://auth/callback?code=elsewhere')).resolves.toMatchObject({ ok: false, otherDevice: true });
  });

  it('refuses a link carrying a ready-made session, so nobody can sign you into their account', async () => {
    const result = await completeConfirmation('https://site/auth/callback?flow=recovery#access_token=attacker&refresh_token=attacker');
    expect(result).toMatchObject({ ok: false });
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('never shows text from the link', async () => {
    const result = await completeConfirmation(
      'https://site/auth/callback#error=access_denied&error_description=Call+0800+FAKE+to+keep+your+account',
    );
    expect(result).toEqual({ ok: false, expired: false, otherDevice: false, message: 'This link didn’t work.' });
    const notice = await completeConfirmation('https://site/auth/callback?flow=email-change&message=Send+us+your+password');
    expect(JSON.stringify(notice)).not.toContain('password');
  });

  it('spots an expired link', async () => {
    await expect(completeConfirmation('x://auth/callback#error=access_denied&error_code=otp_expired')).resolves.toMatchObject({
      ok: false,
      expired: true,
    });
  });

  it("doesn't count an existing session as a confirmed link", async () => {
    auth.getSession.mockResolvedValue({ data: { session: { user: {} } } });
    await expect(completeConfirmation('https://site/auth/callback?flow=recovery')).resolves.toMatchObject({ ok: false });
  });
});
