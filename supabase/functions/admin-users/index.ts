// Edge Function behind the admin dashboard's account controls: suspend, change email or
// password, confirm an email, send a reset link, remove a picture, delete an account.
// Deploy with `npx supabase functions deploy admin-users` (see README). Supabase provides
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to every function.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { AdminError, parseAction, runAdminAction, type ServiceClient } from './actions.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    // The caller's own session decides whether they're an admin, through the same is_admin()
    // the database's admin functions use.
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who } = await caller.auth.getUser();
    if (!who.user) return json(401, { error: 'Sign in first.' });
    const { data: isAdmin, error } = await caller.rpc('is_admin');
    if (error || isAdmin !== true) return json(403, { error: 'Only admins can do that.' });

    const input = parseAction(await req.json().catch(() => null));
    const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await runAdminAction(service as unknown as ServiceClient, who.user.id, input);
    console.log(`admin ${who.user.id} did ${input.action} on ${input.userId}`);
    return json(200, { ok: true });
  } catch (e) {
    if (e instanceof AdminError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: 'Something went wrong. Try again.' });
  }
});
