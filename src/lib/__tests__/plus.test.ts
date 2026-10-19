import { checkoutUrl, NO_PLAN, planFrom, subscriptionActive, unlocked, type Subscription } from '../plus';

jest.mock('../supabase', () => ({ supabase: {}, isSupabaseConfigured: true }));

const NOW = new Date('2026-10-19T12:00:00Z');
const sub = (status: Subscription['status'], ends_at: string | null = null): Subscription => ({
  status,
  plan: 'yearly',
  founding: false,
  renews_at: null,
  ends_at,
  portal_url: null,
});

describe('subscriptionActive', () => {
  it('counts active, on-trial and past-due subscriptions', () => {
    expect(subscriptionActive(sub('active'), NOW)).toBe(true);
    expect(subscriptionActive(sub('on_trial'), NOW)).toBe(true);
    expect(subscriptionActive(sub('past_due'), NOW)).toBe(true);
  });

  it('counts a cancelled one only until it ends', () => {
    expect(subscriptionActive(sub('cancelled', '2026-11-01T00:00:00Z'), NOW)).toBe(true);
    expect(subscriptionActive(sub('cancelled', '2026-10-01T00:00:00Z'), NOW)).toBe(false);
    expect(subscriptionActive(sub('cancelled'), NOW)).toBe(false);
  });

  it('does not count expired, paused or unpaid ones', () => {
    for (const s of ['expired', 'paused', 'unpaid'] as const) expect(subscriptionActive(sub(s), NOW)).toBe(false);
    expect(subscriptionActive(null, NOW)).toBe(false);
  });
});

describe('planFrom', () => {
  it('gives Plus from a subscription or a running trial', () => {
    expect(planFrom(sub('active'), null, NOW)).toMatchObject({ plus: true, source: 'subscription', trialUsed: false });
    expect(planFrom(null, '2026-10-25T00:00:00Z', NOW)).toMatchObject({ plus: true, source: 'trial', trialUsed: true });
  });

  it('is the free plan once the trial is over', () => {
    expect(planFrom(null, '2026-10-01T00:00:00Z', NOW)).toMatchObject({ available: true, plus: false, source: null, trialUsed: true });
  });
});

describe('unlocked', () => {
  it('keeps everything open until Plus is set up, then only with Plus', () => {
    expect(unlocked(NO_PLAN)).toBe(true);
    expect(unlocked(planFrom(null, null, NOW))).toBe(false);
    expect(unlocked(planFrom(sub('active'), null, NOW))).toBe(true);
  });
});

describe('checkoutUrl', () => {
  const links = { monthly: 'https://shop.lemonsqueezy.com/buy/abc', yearly: 'https://shop.lemonsqueezy.com/buy/def?x=1', founding: '' };

  it('adds the person’s id and email to the checkout link', () => {
    expect(checkoutUrl('monthly', { id: 'u1', email: 'a+b@example.com' }, links)).toBe(
      'https://shop.lemonsqueezy.com/buy/abc?checkout[custom][user_id]=u1&checkout[email]=a%2Bb%40example.com',
    );
    expect(checkoutUrl('yearly', { id: 'u1' }, links)).toBe('https://shop.lemonsqueezy.com/buy/def?x=1&checkout[custom][user_id]=u1');
  });

  it('gives no link when the plan has none or it is not https', () => {
    expect(checkoutUrl('founding', { id: 'u1' }, links)).toBeNull();
    expect(checkoutUrl('monthly', { id: 'u1' }, { ...links, monthly: 'http://x' })).toBeNull();
  });
});
