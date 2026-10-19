import { AdminError, parseAction, runAdminAction, type ServiceClient } from '../../../supabase/functions/admin-users/actions';

const ME = '00000000-0000-0000-0000-00000000000a';
const SAM = '00000000-0000-0000-0000-00000000000b';

function fakeService({ admin = false, billing = false, files = ['avatar-1.jpg'] }: { admin?: boolean; billing?: boolean; files?: string[] } = {}) {
  const bucket = {
    list: jest.fn(async () => ({ data: files.map((name) => ({ name })), error: null })),
    remove: jest.fn(async () => ({ error: null })),
  };
  const profilesEq = jest.fn(async () => ({ error: null }));
  const profilesUpdate = jest.fn(() => ({ eq: profilesEq }));
  const service = {
    auth: {
      admin: {
        getUserById: jest.fn(async () => ({ data: { user: { email: 'sam@example.com' } }, error: null })),
        updateUserById: jest.fn(async () => ({ error: null })),
        deleteUser: jest.fn(async () => ({ error: null })),
      },
      resetPasswordForEmail: jest.fn(async () => ({ error: null })),
    },
    storage: { from: jest.fn(() => bucket) },
    from: jest.fn((table: string) =>
      table === 'profiles'
        ? { update: profilesUpdate }
        : lookup(table === 'app_admins' ? admin && { user_id: SAM } : billing && { status: 'active' }),
    ),
  };
  return { service: service as unknown as ServiceClient, raw: service, bucket, profilesUpdate, profilesEq };
}

/** A select().eq()...maybeSingle() chain that finds `row`, or nothing. */
function lookup(row: object | false) {
  const chain: Record<string, unknown> = { maybeSingle: async () => ({ data: row || null, error: null }) };
  chain.select = chain.eq = chain.in = () => chain;
  return chain;
}

describe('admin-users function', () => {
  describe('reading the request', () => {
    it('accepts the known actions for a user id', () => {
      expect(parseAction({ action: 'suspend', userId: SAM })).toEqual({ action: 'suspend', userId: SAM });
      expect(parseAction({ action: 'set_email', userId: SAM, email: ' sam@new.test ' })).toEqual({
        action: 'set_email',
        userId: SAM,
        email: 'sam@new.test',
      });
    });

    it('refuses anything else', () => {
      expect(() => parseAction(null)).toThrow('Unknown action.');
      expect(() => parseAction({ action: 'drop_tables', userId: SAM })).toThrow('Unknown action.');
      expect(() => parseAction({ action: 'suspend', userId: 'sam' })).toThrow(/id is missing/);
      expect(() => parseAction({ action: 'set_email', userId: SAM, email: 'nope' })).toThrow(/email address/);
      expect(() => parseAction({ action: 'set_password', userId: SAM, password: '123' })).toThrow(/at least 6/);
    });
  });

  it('suspends until lifted, and lifts it', async () => {
    const { service, raw } = fakeService();
    await runAdminAction(service, ME, { action: 'suspend', userId: SAM });
    await runAdminAction(service, ME, { action: 'unsuspend', userId: SAM });
    expect(raw.auth.admin.updateUserById.mock.calls).toEqual([
      [SAM, { ban_duration: '876000h' }],
      [SAM, { ban_duration: 'none' }],
    ]);
  });

  it('changes an email without sending a confirmation, and sets passwords', async () => {
    const { service, raw } = fakeService();
    await runAdminAction(service, ME, { action: 'set_email', userId: SAM, email: 'sam@new.test' });
    await runAdminAction(service, ME, { action: 'set_password', userId: SAM, password: 'secret123' });
    await runAdminAction(service, ME, { action: 'confirm_email', userId: SAM });
    expect(raw.auth.admin.updateUserById.mock.calls).toEqual([
      [SAM, { email: 'sam@new.test', email_confirm: true }],
      [SAM, { password: 'secret123' }],
      [SAM, { email_confirm: true }],
    ]);
  });

  it('emails a reset link to the account’s address', async () => {
    const { service, raw } = fakeService();
    await runAdminAction(service, ME, { action: 'send_password_reset', userId: SAM, redirectTo: 'bookishproblem://auth/callback' });
    expect(raw.auth.resetPasswordForEmail).toHaveBeenCalledWith('sam@example.com', { redirectTo: 'bookishproblem://auth/callback' });
  });

  it('removes a profile picture’s files and clears it from the profile', async () => {
    const { service, bucket, profilesUpdate, profilesEq } = fakeService({ files: ['avatar-1.jpg', 'avatar-2.jpg'] });
    await runAdminAction(service, ME, { action: 'remove_avatar', userId: SAM });
    expect(bucket.list).toHaveBeenCalledWith(SAM);
    expect(bucket.remove).toHaveBeenCalledWith([`${SAM}/avatar-1.jpg`, `${SAM}/avatar-2.jpg`]);
    expect(profilesUpdate).toHaveBeenCalledWith({ avatar_url: null });
    expect(profilesEq).toHaveBeenCalledWith('id', SAM);
  });

  it('deletes an account along with its picture files', async () => {
    const { service, raw, bucket } = fakeService();
    await runAdminAction(service, ME, { action: 'delete_user', userId: SAM });
    expect(bucket.remove).toHaveBeenCalledWith([`${SAM}/avatar-1.jpg`]);
    expect(raw.auth.admin.deleteUser).toHaveBeenCalledWith(SAM);
  });

  it('won’t delete someone whose Plus subscription is still billing', async () => {
    const { service, raw, bucket } = fakeService({ billing: true });
    await expect(runAdminAction(service, ME, { action: 'delete_user', userId: SAM })).rejects.toThrow(/Cancel it in Lemon Squeezy/);
    expect(bucket.remove).not.toHaveBeenCalled();
    expect(raw.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it('won’t delete an admin, or let admins suspend or delete themselves', async () => {
    const { service, raw } = fakeService({ admin: true });
    await expect(runAdminAction(service, ME, { action: 'delete_user', userId: SAM })).rejects.toThrow(/admin access/);
    await expect(runAdminAction(service, ME, { action: 'suspend', userId: ME })).rejects.toThrow(AdminError);
    await expect(runAdminAction(service, ME, { action: 'delete_user', userId: ME })).rejects.toThrow(/your own account/);
    expect(raw.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(raw.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it('passes on Supabase’s refusal as a 400', async () => {
    const { service, raw } = fakeService();
    raw.auth.admin.updateUserById.mockResolvedValueOnce({ error: { message: 'Email address already registered' } } as never);
    await expect(runAdminAction(service, ME, { action: 'set_email', userId: SAM, email: 'a@b.co' })).rejects.toMatchObject({
      status: 400,
      message: 'Email address already registered',
    });
  });
});
