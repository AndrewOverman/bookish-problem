// The parts of the Lemon Squeezy webhook that don't need Deno, so Jest can test them too.

export type Plan = 'monthly' | 'yearly' | 'founding';

/** Lemon Squeezy product variant ids for each plan, from the function's secrets. */
export type VariantIds = Partial<Record<Plan, string>>;

/** One row of public.subscriptions, as the webhook writes it. */
export type SubscriptionRow = {
  user_id?: string;
  status: string;
  plan: Plan;
  renews_at: string | null;
  ends_at: string | null;
  provider_customer_id: string | null;
  provider_subscription_id: string;
  portal_url: string | null;
  /** When Lemon Squeezy last changed the subscription; older events than the saved one are skipped. */
  provider_updated_at: string | null;
};

const STATUSES = ['on_trial', 'active', 'paused', 'past_due', 'unpaid', 'cancelled', 'expired'];

type Payload = {
  meta?: { event_name?: string; custom_data?: { user_id?: unknown } };
  data?: {
    id?: string | number;
    type?: string;
    attributes?: {
      status?: string;
      customer_id?: string | number;
      variant_id?: string | number;
      renews_at?: string | null;
      ends_at?: string | null;
      updated_at?: string | null;
      urls?: { customer_portal?: string | null };
    };
  };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings without stopping at the first difference, so timing gives nothing away. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Whether a request really came from Lemon Squeezy: its X-Signature header is the
 * hex HMAC-SHA256 of the raw body, keyed with the webhook's signing secret.
 */
export async function verifySignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody)));
  return sameText(expected, signature.trim().toLowerCase());
}

/**
 * The subscription row a webhook event describes, or null for events that aren't about a
 * subscription of one of our plans. The user id comes from the checkout link the app built
 * (custom data); later events for the same subscription are matched by its id instead.
 */
export function subscriptionFromEvent(payload: Payload, variants: VariantIds): SubscriptionRow | null {
  const eventName = payload.meta?.event_name ?? '';
  const data = payload.data;
  const a = data?.attributes;
  if (!eventName.startsWith('subscription_') || data?.type !== 'subscriptions' || !a || data.id == null) return null;
  if (!a.status || !STATUSES.includes(a.status)) return null;

  const variant = String(a.variant_id ?? '');
  const plan = (Object.keys(variants) as Plan[]).find((p) => variants[p] && variants[p] === variant);
  if (!plan) return null;

  const userId = payload.meta?.custom_data?.user_id;
  const portal = a.urls?.customer_portal;
  return {
    ...(typeof userId === 'string' && UUID.test(userId) ? { user_id: userId } : {}),
    status: a.status,
    plan,
    renews_at: a.renews_at ?? null,
    ends_at: a.ends_at ?? null,
    provider_customer_id: a.customer_id == null ? null : String(a.customer_id),
    provider_subscription_id: String(data.id),
    portal_url: portal && portal.startsWith('https://') ? portal : null,
    provider_updated_at: a.updated_at ?? null,
  };
}
