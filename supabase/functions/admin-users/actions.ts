// What the admin dashboard can do to someone's sign-in. Runs inside the admin-users Edge
// Function with Supabase's service key, after index.ts has checked the caller is an admin.
// Kept free of Deno imports so the app's Jest tests can run it against a fake client.

export type AdminAction =
  | { action: 'suspend'; userId: string }
  | { action: 'unsuspend'; userId: string }
  | { action: 'set_email'; userId: string; email: string }
  | { action: 'set_password'; userId: string; password: string }
  | { action: 'confirm_email'; userId: string }
  | { action: 'send_password_reset'; userId: string; redirectTo?: string }
  | { action: 'remove_avatar'; userId: string }
  | { action: 'delete_user'; userId: string };

/** A refusal with the HTTP status to send and a message the dashboard shows as is. */
export class AdminError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Failure = { message: string } | null;

/** The parts of a service-key Supabase client the actions use. */
export type ServiceClient = {
  auth: {
    admin: {
      getUserById(id: string): Promise<{ data: { user: { email?: string } | null }; error: Failure }>;
      updateUserById(id: string, attributes: Record<string, unknown>): Promise<{ error: Failure }>;
      deleteUser(id: string): Promise<{ error: Failure }>;
    };
    resetPasswordForEmail(email: string, options?: { redirectTo?: string }): Promise<{ error: Failure }>;
  };
  storage: {
    from(bucket: string): {
      list(folder: string): Promise<{ data: { name: string }[] | null; error: Failure }>;
      remove(paths: string[]): Promise<{ error: Failure }>;
    };
  };
  from(table: string): any;
};

const ACTIONS = ['suspend', 'unsuspend', 'set_email', 'set_password', 'confirm_email', 'send_password_reset', 'remove_avatar', 'delete_user'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 6;
/** Subscription statuses that still bill, as in delete_my_account() (migration 0012). */
const LIVE_SUBSCRIPTION = ['active', 'on_trial', 'past_due', 'paused', 'unpaid'];
/** Long enough to mean "until an admin lifts it". */
const SUSPENDED = '876000h';

/** Checks the request body and turns it into an action, or refuses with a 400. */
export function parseAction(body: unknown): AdminAction {
  const input = (body ?? {}) as Record<string, unknown>;
  if (typeof input.action !== 'string' || !ACTIONS.includes(input.action)) throw new AdminError(400, 'Unknown action.');
  if (typeof input.userId !== 'string' || !UUID.test(input.userId)) throw new AdminError(400, 'Which user? The id is missing.');
  if (input.action === 'set_email') {
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    if (!EMAIL.test(email)) throw new AdminError(400, 'That doesn’t look like an email address.');
    return { action: 'set_email', userId: input.userId, email };
  }
  if (input.action === 'set_password') {
    if (typeof input.password !== 'string' || input.password.length < PASSWORD_MIN) {
      throw new AdminError(400, `Passwords need at least ${PASSWORD_MIN} characters.`);
    }
    return { action: 'set_password', userId: input.userId, password: input.password };
  }
  if (input.action === 'send_password_reset') {
    const redirectTo = typeof input.redirectTo === 'string' ? input.redirectTo : undefined;
    return { action: 'send_password_reset', userId: input.userId, redirectTo };
  }
  return { action: input.action, userId: input.userId } as AdminAction;
}

function check(error: Failure) {
  if (error) throw new AdminError(400, error.message);
}

/** Deletes every file in the person's avatars/<id>/ folder and clears the picture on their profile. */
async function removeAvatarFiles(service: ServiceClient, userId: string) {
  const bucket = service.storage.from('avatars');
  const { data, error } = await bucket.list(userId);
  check(error);
  const paths = (data ?? []).map((f) => `${userId}/${f.name}`);
  if (paths.length) check((await bucket.remove(paths)).error);
}

/** Does one action. `callerId` is the admin asking, who can't suspend or delete themselves. */
export async function runAdminAction(service: ServiceClient, callerId: string, input: AdminAction): Promise<void> {
  const { userId } = input;
  const admin = service.auth.admin;
  if ((input.action === 'suspend' || input.action === 'delete_user') && userId === callerId) {
    throw new AdminError(400, input.action === 'suspend' ? 'You can’t suspend your own account.' : 'You can’t delete your own account here.');
  }

  switch (input.action) {
    case 'suspend':
      return check((await admin.updateUserById(userId, { ban_duration: SUSPENDED })).error);
    case 'unsuspend':
      return check((await admin.updateUserById(userId, { ban_duration: 'none' })).error);
    case 'set_email':
      // Confirmed straight away: the admin is vouching for it, and no email goes out.
      return check((await admin.updateUserById(userId, { email: input.email, email_confirm: true })).error);
    case 'set_password':
      return check((await admin.updateUserById(userId, { password: input.password })).error);
    case 'confirm_email':
      return check((await admin.updateUserById(userId, { email_confirm: true })).error);
    case 'send_password_reset': {
      const { data, error } = await admin.getUserById(userId);
      check(error);
      const email = data.user?.email;
      if (!email) throw new AdminError(400, 'This account has no email address to send a reset link to.');
      return check((await service.auth.resetPasswordForEmail(email, { redirectTo: input.redirectTo })).error);
    }
    case 'remove_avatar': {
      await removeAvatarFiles(service, userId);
      const { error } = await service.from('profiles').update({ avatar_url: null }).eq('id', userId);
      return check(error);
    }
    case 'delete_user': {
      const { data: isAdmin, error } = await service.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle();
      check(error);
      if (isAdmin) throw new AdminError(400, 'Take away their admin access before deleting the account.');
      // Same rule as deleting your own account: Lemon Squeezy would keep billing someone who no longer exists.
      const { data: billing, error: billingError } = await service
        .from('subscriptions')
        .select('status')
        .eq('user_id', userId)
        .in('status', LIVE_SUBSCRIPTION)
        .maybeSingle();
      check(billingError);
      if (billing) throw new AdminError(400, 'Their Plus subscription is still running. Cancel it in Lemon Squeezy first.');
      // Their library, clubs and profile go with the account (on delete cascade); the picture files don't.
      await removeAvatarFiles(service, userId);
      return check((await admin.deleteUser(userId)).error);
    }
  }
}
