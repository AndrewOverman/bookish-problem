import { subscriptionFromEvent, verifySignature } from '../../../supabase/functions/lemon-squeezy-webhook/subscription';

const VARIANTS = { monthly: '111', yearly: '222', founding: '333' };
const USER = '5b0c6a0e-2c4c-4c1e-9d55-0d2f2b6f3a10';

async function hmacHex(body: string, secret: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function event(overrides: { event?: string; status?: string; variant?: number; userId?: unknown; portal?: string } = {}) {
  return {
    meta: { event_name: overrides.event ?? 'subscription_created', custom_data: { user_id: overrides.userId ?? USER } },
    data: {
      id: 42,
      type: 'subscriptions',
      attributes: {
        status: overrides.status ?? 'active',
        customer_id: 7,
        variant_id: overrides.variant ?? 222,
        renews_at: '2027-10-19T00:00:00Z',
        ends_at: null,
        updated_at: '2026-10-19T12:00:00Z',
        urls: { customer_portal: overrides.portal ?? 'https://store.lemonsqueezy.com/billing?x=1' },
      },
    },
  };
}

describe('verifySignature', () => {
  const body = JSON.stringify(event());
  let good = '';
  beforeAll(async () => {
    good = await hmacHex(body, 'shh');
  });

  it('accepts the HMAC of the raw body', async () => {
    // Known answer, so the test doesn't only agree with itself.
    expect(await hmacHex('hello', 'key')).toBe('9307b3b915efb5171ff14d8cb55fbcc798c6c0ef1456d66ded1a6aa723a58b7b');
    expect(await verifySignature(body, good, 'shh')).toBe(true);
    expect(await verifySignature(body, good.toUpperCase(), 'shh')).toBe(true);
  });

  it('rejects a wrong, missing or differently keyed signature', async () => {
    expect(await verifySignature(body + ' ', good, 'shh')).toBe(false);
    expect(await verifySignature(body, null, 'shh')).toBe(false);
    expect(await verifySignature(body, good, 'other')).toBe(false);
    expect(await verifySignature(body, good, '')).toBe(false);
  });
});

describe('subscriptionFromEvent', () => {
  it('maps a subscription event to a row', () => {
    expect(subscriptionFromEvent(event(), VARIANTS)).toEqual({
      user_id: USER,
      status: 'active',
      plan: 'yearly',
      renews_at: '2027-10-19T00:00:00Z',
      ends_at: null,
      provider_customer_id: '7',
      provider_subscription_id: '42',
      portal_url: 'https://store.lemonsqueezy.com/billing?x=1',
      provider_updated_at: '2026-10-19T12:00:00Z',
    });
  });

  it('picks the plan from the variant', () => {
    expect(subscriptionFromEvent(event({ variant: 333 }), VARIANTS)?.plan).toBe('founding');
    expect(subscriptionFromEvent(event({ variant: 111 }), VARIANTS)?.plan).toBe('monthly');
  });

  it('ignores other events, unknown variants and unknown statuses', () => {
    expect(subscriptionFromEvent(event({ event: 'order_created' }), VARIANTS)).toBeNull();
    expect(subscriptionFromEvent(event({ variant: 999 }), VARIANTS)).toBeNull();
    expect(subscriptionFromEvent(event({ status: 'weird' }), VARIANTS)).toBeNull();
    expect(subscriptionFromEvent(event(), {})).toBeNull();
  });

  it('leaves out a user id that is not a UUID, and a portal link that is not https', () => {
    const row = subscriptionFromEvent(event({ userId: "x' or 1=1", portal: 'javascript:alert(1)' }), VARIANTS);
    expect(row).not.toHaveProperty('user_id');
    expect(row?.portal_url).toBeNull();
  });
});
