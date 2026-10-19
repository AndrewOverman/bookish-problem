-- Bookish Problem Plus, the free plan's limits, spine colour themes and deleting your account.
-- Run after 0001-0011.
--
-- Plus is sold through Lemon Squeezy. Its webhook (supabase/functions/lemon-squeezy-webhook)
-- writes each person's subscription here with the service role; nobody can write their own
-- row from the app, so nobody can give themselves Plus. Anyone can also take one 14-day
-- free trial, no card needed, through start_plus_trial().
--
-- The free plan keeps everything people already have. Over a limit on the day this runs
-- (more than 3 tags on a book, more than one club of their own), they keep what they have
-- but can't add more until they're under it or have Plus.

-- ---------------------------------------------------------------------------
-- 1. Subscriptions and trials
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Lemon Squeezy's subscription status, as sent.
  status text not null check (status in ('on_trial', 'active', 'paused', 'past_due', 'unpaid', 'cancelled', 'expired')),
  plan text not null check (plan in ('monthly', 'yearly', 'founding')),
  -- Once a founding member, always one (a trigger keeps it set), for the badge.
  founding boolean not null default false,
  renews_at timestamptz,
  -- When a cancelled subscription stops giving Plus.
  ends_at timestamptz,
  provider_customer_id text,
  provider_subscription_id text unique,
  -- Lemon Squeezy's page for changing card or cancelling.
  portal_url text check (portal_url is null or portal_url ~ '^https://'),
  updated_at timestamptz not null default now()
);

create function public.subscriptions_keep_founding()
returns trigger language plpgsql set search_path = public as $$
begin
  new.founding := new.founding or new.plan = 'founding' or (tg_op = 'UPDATE' and old.founding);
  new.updated_at := now();
  return new;
end;
$$;

create trigger subscriptions_keep_founding
  before insert or update on public.subscriptions
  for each row execute function public.subscriptions_keep_founding();

create table public.plus_trials (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null
);

alter table public.subscriptions enable row level security;
alter table public.plus_trials enable row level security;

create policy "see own subscription" on public.subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "see own trial" on public.plus_trials
  for select to authenticated using (user_id = auth.uid());

-- Only the webhook (service role) and the functions below write these.
revoke insert, update, delete on public.subscriptions from anon, authenticated;
revoke insert, update, delete on public.plus_trials from anon, authenticated;

-- Whether someone has Plus right now: a subscription that's paid up (or in Lemon Squeezy's
-- short grace period while a card retries), a cancelled one that hasn't run out yet, or a
-- free trial. Security definer so the limit triggers can ask about anyone.
create function public.has_plus(uid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
      select 1 from public.subscriptions s
      where s.user_id = uid
        and (s.status in ('active', 'on_trial', 'past_due')
          or (s.status = 'cancelled' and s.ends_at > now()))
    )
    or exists (select 1 from public.plus_trials t where t.user_id = uid and t.ends_at > now());
$$;

revoke execute on function public.has_plus(uuid) from public, anon;
grant execute on function public.has_plus(uuid) to authenticated;

-- Starts the signed-in person's one free trial and returns when it ends.
create function public.start_plus_trial()
returns timestamptz
language plpgsql
security definer set search_path = public
as $$
declare
  ends timestamptz := now() + interval '14 days';
begin
  if auth.uid() is null then
    raise exception 'Sign in to start a trial.';
  end if;
  if exists (select 1 from public.plus_trials where user_id = auth.uid()) then
    raise exception 'You''ve already had your free trial.' using errcode = 'check_violation';
  end if;
  if public.has_plus(auth.uid()) then
    raise exception 'You already have Plus.' using errcode = 'check_violation';
  end if;
  insert into public.plus_trials (user_id, ends_at) values (auth.uid(), ends);
  return ends;
end;
$$;

revoke execute on function public.start_plus_trial() from public, anon;
grant execute on function public.start_plus_trial() to authenticated;

-- The founding-member price is for the first 200 people.
create function public.founding_spots_left()
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, 200 - (select count(*) from public.subscriptions where founding))::int;
$$;

grant execute on function public.founding_spots_left() to anon, authenticated;

-- The badge on someone's profile: 'founding', 'plus', or null. Trials don't get one.
create function public.supporter_badge(uid uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when s.founding then 'founding'
    when s.status in ('active', 'on_trial', 'past_due') or (s.status = 'cancelled' and s.ends_at > now()) then 'plus'
  end
  from public.subscriptions s
  where s.user_id = uid;
$$;

revoke execute on function public.supporter_badge(uuid) from public, anon;
grant execute on function public.supporter_badge(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Free plan limits
-- ---------------------------------------------------------------------------

-- Tags: 3 per book on the free plan, 10 with Plus (the 10 is still checked by 0004).
create function public.user_books_tags_limit()
returns trigger language plpgsql set search_path = public as $$
begin
  if cardinality(new.tags) > 3
    and cardinality(new.tags) > coalesce(cardinality(case when tg_op = 'UPDATE' then old.tags end), 0)
    and not public.has_plus(new.user_id) then
    raise exception 'The free plan allows 3 tags per book. Plus allows 10.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger user_books_tags_limit
  before insert or update of tags on public.user_books
  for each row execute function public.user_books_tags_limit();

-- Clubs: anyone can join any number, but starting more than one needs Plus.
create function public.book_clubs_free_limit()
returns trigger language plpgsql set search_path = public as $$
begin
  -- One start at a time per person, so two quick starts can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('book_clubs:' || new.owner_id::text));
  if not public.has_plus(new.owner_id)
    and exists (select 1 from public.book_clubs where owner_id = new.owner_id) then
    raise exception 'The free plan lets you start one club. Plus lets you start as many as you like.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger book_clubs_free_limit
  before insert on public.book_clubs
  for each row execute function public.book_clubs_free_limit();

-- ---------------------------------------------------------------------------
-- 3. Spine colour themes (Plus). Everyone keeps 'classic'; the app falls back to it
--    when Plus runs out, so a lapsed choice needs no clean-up here.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column spine_theme text not null default 'classic'
  constraint profiles_spine_theme_check check (spine_theme in ('classic', 'pastel', 'midnight', 'botanical'));

create function public.profiles_spine_theme_plus()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.spine_theme <> 'classic'
    and new.spine_theme is distinct from old.spine_theme
    and not public.has_plus(new.id) then
    raise exception 'Spine colors are part of Plus.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger profiles_spine_theme_plus
  before update of spine_theme on public.profiles
  for each row execute function public.profiles_spine_theme_plus();

-- ---------------------------------------------------------------------------
-- 4. Deleting your account. Removing the auth user cascades to the profile and
--    everything hanging off it: copies, statuses, friendships, loans, clubs you own,
--    club posts, votes and the rest. Books you added to the shared catalogue stay,
--    since other people may own them too. The app removes your profile picture first.
--    A subscription still being charged has to be cancelled first, or Lemon Squeezy
--    would keep billing someone who no longer has an account.
-- ---------------------------------------------------------------------------
create function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your account.';
  end if;
  if exists (
    select 1 from public.subscriptions
    where user_id = auth.uid() and status in ('active', 'on_trial', 'past_due', 'paused', 'unpaid')
  ) then
    raise exception 'Cancel your Plus subscription before deleting your account.' using errcode = 'check_violation';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
