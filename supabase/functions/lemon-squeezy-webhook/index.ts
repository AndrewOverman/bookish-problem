// Lemon Squeezy webhook: keeps public.subscriptions in step with each Plus subscription.
//
// Deploy without JWT checks, since Lemon Squeezy signs requests itself:
//   supabase functions deploy lemon-squeezy-webhook --no-verify-jwt
// Secrets (supabase secrets set NAME=value):
//   LEMON_SQUEEZY_WEBHOOK_SECRET   the signing secret from the Lemon Squeezy webhook
//   LEMON_SQUEEZY_VARIANT_MONTHLY  variant id of the $3.99/month plan
//   LEMON_SQUEEZY_VARIANT_YEARLY   variant id of the $29/year plan
//   LEMON_SQUEEZY_VARIANT_FOUNDING variant id of the $19/year founding-member plan
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { subscriptionFromEvent, verifySignature } from './subscription.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const variants = {
  monthly: Deno.env.get('LEMON_SQUEEZY_VARIANT_MONTHLY'),
  yearly: Deno.env.get('LEMON_SQUEEZY_VARIANT_YEARLY'),
  founding: Deno.env.get('LEMON_SQUEEZY_VARIANT_FOUNDING'),
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const body = await req.text();
  const secret = Deno.env.get('LEMON_SQUEEZY_WEBHOOK_SECRET') ?? '';
  if (!(await verifySignature(body, req.headers.get('X-Signature'), secret))) {
    return new Response('Bad signature', { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  const row = subscriptionFromEvent(payload as Parameters<typeof subscriptionFromEvent>[0], variants);
  // Not a subscription event for one of our plans: acknowledge it so it isn't retried.
  if (!row) return new Response('Ignored', { status: 200 });

  // The database skips events older than the saved one and won't let a new subscription
  // replace a different one that's still going (see save_subscription_event in 0012).
  const { data: outcome, error } = await supabase.rpc('save_subscription_event', { event: row });
  if (outcome === 'kept') console.warn('Kept the existing subscription on this account', row.provider_subscription_id);
  if (error) {
    console.error('Saving subscription failed', error);
    // A 500 makes Lemon Squeezy retry later.
    return new Response('Could not save', { status: 500 });
  }
  return new Response('OK', { status: 200 });
});
