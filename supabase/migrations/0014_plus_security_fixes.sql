-- Security fixes for Plus that were meant to ship inside 0012, which was already applied
-- before they were written. Run after 0001-0013. Safe to run more than once.
--
-- 1. has_plus only tells a signed-in person about themselves, so nobody can find out who
--    is on a trial or paying.
-- 2. The Lemon Squeezy webhook saves events through save_subscription_event, which skips
--    events older than the one already saved and won't let a checkout replace a different
--    subscription that's still going on that account.

-- When Lemon Squeezy last changed the subscription, so a late retry of an older event
-- can't undo a newer one. Empty for rows saved by hand or before this.
alter table public.subscriptions add column if not exists provider_updated_at timestamptz;

-- Whether someone has Plus right now: a subscription that's paid up (or in Lemon Squeezy's
-- short grace period while a card retries), a cancelled one that hasn't run out yet, or a
-- free trial. Security definer so it can read the tables; signed-in people only get an
-- answer about themselves (always false for anyone else), so nobody can find out who is
-- on a trial. The limit triggers only ever ask about the person making the change.
create or replace function public.has_plus(uid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
      select 1 from public.subscriptions s
      where s.user_id = uid
        and (auth.uid() is null or uid = auth.uid())
        and (s.status in ('active', 'on_trial', 'past_due')
          or (s.status = 'cancelled' and s.ends_at > now()))
    )
    or exists (
      select 1 from public.plus_trials t
      where t.user_id = uid and (auth.uid() is null or uid = auth.uid()) and t.ends_at > now()
    );
$$;

-- The webhook saves each Lemon Squeezy event through this, so the checks happen in one
-- transaction:
--   * an event older than the one already saved is skipped (Lemon Squeezy retries failed
--     deliveries, so an old "active" can arrive after "expired");
--   * a subscription stays with the account it was first saved to;
--   * the user id comes from the checkout link, which a buyer can edit, so a new
--     subscription never replaces a different one that is still going on that account.
-- Returns what happened: 'saved', 'stale', 'kept' (refused) or 'unknown' (no account).
create or replace function public.save_subscription_event(event jsonb)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  sub_id text := event ->> 'provider_subscription_id';
  target uuid := (event ->> 'user_id')::uuid;
  incoming timestamptz := (event ->> 'provider_updated_at')::timestamptz;
  existing public.subscriptions;
begin
  if sub_id is null then
    raise exception 'The event has no subscription id.';
  end if;
  perform pg_advisory_xact_lock(hashtext('subscription:' || sub_id));

  select * into existing from public.subscriptions where provider_subscription_id = sub_id for update;
  if found then
    if incoming < existing.provider_updated_at then
      return 'stale';
    end if;
    update public.subscriptions set
      status = event ->> 'status',
      plan = event ->> 'plan',
      renews_at = (event ->> 'renews_at')::timestamptz,
      ends_at = (event ->> 'ends_at')::timestamptz,
      provider_customer_id = event ->> 'provider_customer_id',
      portal_url = event ->> 'portal_url',
      provider_updated_at = coalesce(incoming, existing.provider_updated_at)
    where user_id = existing.user_id;
    return 'saved';
  end if;

  if target is null then
    return 'unknown';
  end if;
  perform pg_advisory_xact_lock(hashtext('subscription-user:' || target::text));
  select * into existing from public.subscriptions where user_id = target for update;
  if found and existing.provider_subscription_id is distinct from sub_id
    and (existing.status in ('active', 'on_trial', 'past_due', 'paused', 'unpaid')
      or (existing.status = 'cancelled' and existing.ends_at > now())) then
    return 'kept';
  end if;

  insert into public.subscriptions
    (user_id, status, plan, renews_at, ends_at, provider_customer_id, provider_subscription_id, portal_url, provider_updated_at)
  values (
    target, event ->> 'status', event ->> 'plan', (event ->> 'renews_at')::timestamptz, (event ->> 'ends_at')::timestamptz,
    event ->> 'provider_customer_id', sub_id, event ->> 'portal_url', incoming
  )
  on conflict (user_id) do update set
    status = excluded.status,
    plan = excluded.plan,
    renews_at = excluded.renews_at,
    ends_at = excluded.ends_at,
    provider_customer_id = excluded.provider_customer_id,
    provider_subscription_id = excluded.provider_subscription_id,
    portal_url = excluded.portal_url,
    provider_updated_at = excluded.provider_updated_at;
  return 'saved';
end;
$$;

revoke execute on function public.save_subscription_event(jsonb) from public, anon, authenticated;
grant execute on function public.save_subscription_event(jsonb) to service_role;
