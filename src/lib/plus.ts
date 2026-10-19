import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';

/** What the free plan allows. The database enforces the same limits (migration 0012). */
export const FREE_LIMITS = { tagsPerBook: 3, clubsOwned: 1 } as const;
export const TRIAL_DAYS = 14;
export const FOUNDING_SPOTS = 200;

export type PlusPlan = 'monthly' | 'yearly' | 'founding';

export const PRICES: Record<PlusPlan, { price: string; per: string; note?: string }> = {
  yearly: { price: '$29', per: 'year', note: 'About $2.42 a month' },
  monthly: { price: '$3.99', per: 'month' },
  founding: { price: '$19', per: 'year', note: 'For as long as you stay subscribed' },
};

/** What Plus adds, in the order the upgrade page lists it. */
export const PLUS_FEATURES = [
  { icon: 'pricetags-outline', title: 'Up to 10 tags per book', detail: 'The free plan allows 3.' },
  { icon: 'people-outline', title: 'Start as many book clubs as you like', detail: 'The free plan lets you start one. Joining is always free.' },
  { icon: 'stats-chart-outline', title: 'Reading charts', detail: 'Books and pages per year and per month.' },
  { icon: 'cloud-upload-outline', title: 'Import from Goodreads or StoryGraph', detail: 'Bring your whole library across from a CSV export.' },
  { icon: 'color-palette-outline', title: 'Spine colors', detail: 'Pastel, Midnight and Botanical shelves.' },
  { icon: 'ribbon-outline', title: 'A supporter badge on your profile', detail: 'Founding members keep theirs for good.' },
] as const;

export type Subscription = {
  status: string;
  plan: PlusPlan;
  founding: boolean;
  renews_at: string | null;
  ends_at: string | null;
  portal_url: string | null;
};

export type PlanState = {
  /** False until migration 0012 has run. Nothing is locked until then. */
  available: boolean;
  plus: boolean;
  /** Where Plus comes from right now. */
  source: 'subscription' | 'trial' | null;
  subscription: Subscription | null;
  trialEndsAt: string | null;
  trialUsed: boolean;
};

export const NO_PLAN: PlanState = {
  available: false,
  plus: false,
  source: null,
  subscription: null,
  trialEndsAt: null,
  trialUsed: false,
};

/** Whether a subscription gives Plus right now. Matches public.has_plus(). */
export function subscriptionActive(s: Pick<Subscription, 'status' | 'ends_at'> | null, now = new Date()): boolean {
  if (!s) return false;
  if (['active', 'on_trial', 'past_due'].includes(s.status)) return true;
  return s.status === 'cancelled' && !!s.ends_at && new Date(s.ends_at) > now;
}

export function planFrom(subscription: Subscription | null, trialEndsAt: string | null, now = new Date()): PlanState {
  const paid = subscriptionActive(subscription, now);
  const trial = !!trialEndsAt && new Date(trialEndsAt) > now;
  return {
    available: true,
    plus: paid || trial,
    source: paid ? 'subscription' : trial ? 'trial' : null,
    subscription,
    trialEndsAt,
    trialUsed: !!trialEndsAt,
  };
}

/** Whether Plus features are open: with Plus, or before plans exist at all. */
export const unlocked = (state: PlanState) => !state.available || state.plus;

async function fetchPlan(userId: string): Promise<PlanState> {
  const [sub, trial] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('status, plan, founding, renews_at, ends_at, portal_url')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase.from('plus_trials').select('ends_at').eq('user_id', userId).maybeSingle(),
  ]);
  // Before migration 0012 the tables don't exist; keep everything open.
  if (sub.error || trial.error) return NO_PLAN;
  return planFrom((sub.data as Subscription | null) ?? null, (trial.data as { ends_at: string } | null)?.ends_at ?? null);
}

// Shared across screens, so starting a trial unlocks everything at once.
let cached: { userId: string; state: PlanState } | null = null;
const listeners = new Set<() => void>();

function publish(userId: string, state: PlanState) {
  cached = { userId, state };
  listeners.forEach((l) => l());
}

/** For tests: forget the cached plan. */
export function resetPlanCache() {
  cached = null;
}

/** Fetches the plan again, for every screen showing it. */
export async function refreshPlan(userId: string): Promise<PlanState> {
  const state = await fetchPlan(userId);
  publish(userId, state);
  return state;
}

/** The signed-in user's plan. `loading` is true until the first fetch for this user returns. */
export function usePlan(userId: string | undefined) {
  const read = useCallback(() => (userId && cached?.userId === userId ? cached.state : null), [userId]);
  const [state, setLocal] = useState<PlanState | null>(read);

  useEffect(() => {
    const listener = () => setLocal(read());
    listeners.add(listener);
    listener();
    if (userId && cached?.userId !== userId) refreshPlan(userId).catch(() => publish(userId, NO_PLAN));
    return () => {
      listeners.delete(listener);
    };
  }, [userId, read]);

  const refresh = useCallback(() => (userId ? refreshPlan(userId) : Promise.resolve(NO_PLAN)), [userId]);
  const plan = state ?? NO_PLAN;
  return { plan, loading: !!userId && !state, unlocked: unlocked(plan), refresh };
}

/** Starts the one free trial and refreshes the plan. */
export async function startTrial(userId: string): Promise<PlanState> {
  const { error } = await supabase.rpc('start_plus_trial');
  if (error) throw new Error(error.message);
  return refreshPlan(userId);
}

/** How many founding-member places are left, or null if that can't be told. */
export async function foundingSpotsLeft(): Promise<number | null> {
  const { data, error } = await supabase.rpc('founding_spots_left');
  return error || typeof data !== 'number' ? null : data;
}

export type SupporterBadge = 'founding' | 'plus';

/** The badge someone's profile shows, if any. */
export async function getSupporterBadge(userId: string): Promise<SupporterBadge | null> {
  const { data, error } = await supabase.rpc('supporter_badge', { uid: userId });
  return !error && (data === 'founding' || data === 'plus') ? data : null;
}

/** Someone's supporter badge, fetched once per person shown. */
export function useSupporterBadge(userId: string | undefined): SupporterBadge | null {
  // Keyed by person, so moving to another profile never shows the last one's badge.
  const [found, setFound] = useState<{ userId: string; badge: SupporterBadge | null } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    getSupporterBadge(userId).then((badge) => live && setFound({ userId, badge }));
    return () => {
      live = false;
    };
  }, [userId]);
  return found && found.userId === userId ? found.badge : null;
}

const CHECKOUT: Record<PlusPlan, string | undefined> = {
  monthly: process.env.EXPO_PUBLIC_LEMON_SQUEEZY_CHECKOUT_MONTHLY,
  yearly: process.env.EXPO_PUBLIC_LEMON_SQUEEZY_CHECKOUT_YEARLY,
  founding: process.env.EXPO_PUBLIC_LEMON_SQUEEZY_CHECKOUT_FOUNDING,
};

/**
 * The Lemon Squeezy checkout link for a plan, carrying the user's id (so the webhook knows
 * whose subscription it is) and email (so they needn't type it). Null when not set up.
 */
export function checkoutUrl(plan: PlusPlan, user: { id: string; email?: string | null }, links = CHECKOUT): string | null {
  const base = links[plan];
  if (!base || !base.startsWith('https://')) return null;
  const params = [`checkout[custom][user_id]=${encodeURIComponent(user.id)}`];
  if (user.email) params.push(`checkout[email]=${encodeURIComponent(user.email)}`);
  return `${base}${base.includes('?') ? '&' : '?'}${params.join('&')}`;
}

/** "November 18, 2026" */
export function formatPlanDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
