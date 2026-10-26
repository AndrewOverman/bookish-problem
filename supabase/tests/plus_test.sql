-- Plus tests: nobody can give themselves Plus, trials work once, the free plan's limits
-- hold without taking anything away, and deleting an account removes its data.
--
-- Run with `npm run test:db` (see README). Everything happens in one transaction
-- that is rolled back, so nothing is left behind.

\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
set client_min_messages = notice;

begin;

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.ok(passed boolean, description text) returns void
language plpgsql as $$
begin
  if passed is distinct from true then
    raise exception 'FAIL: %', description;
  end if;
  raise notice 'ok - %', description;
end;
$$;

create function tests.throws(statement text, description text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    raise notice 'ok - % (%)', description, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement succeeded)', description;
end;
$$;

create function tests.login(user_id uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', user_id::text, true), set_config('role', 'authenticated', true);
$$;

create function tests.anon() returns void
language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('role', 'anon', true);
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
--   alice  free
--   bob    yearly subscriber (written by the webhook, i.e. the service role)
--   carol  free, already over the new limits before this migration's rules applied
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}');

insert into public.books (id, isbn13, title, authors) values
  ('10000000-0000-0000-0000-000000000001', '9780141439518', 'Pride and Prejudice', '{Jane Austen}'),
  ('10000000-0000-0000-0000-000000000002', '9780451524935', '1984', '{George Orwell}');

insert into public.subscriptions (user_id, status, plan, renews_at, provider_subscription_id) values
  ('00000000-0000-0000-0000-00000000000b', 'active', 'yearly', now() + interval '1 year', 'sub_b');

-- Carol's copy already had 5 tags, and she already ran two clubs, before the limits.
alter table public.user_books disable trigger user_books_tags_limit;
alter table public.book_clubs disable trigger book_clubs_free_limit;
insert into public.user_books (id, user_id, book_id, tags) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '{}'),
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '{}'),
  ('20000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', '{a,b,c,d,e}');
insert into public.book_clubs (owner_id, name) values
  ('00000000-0000-0000-0000-00000000000c', 'Carol''s first'),
  ('00000000-0000-0000-0000-00000000000c', 'Carol''s second');
alter table public.user_books enable trigger user_books_tags_limit;
alter table public.book_clubs enable trigger book_clubs_free_limit;

-- ---------------------------------------------------------------------------
-- Nobody can give themselves Plus
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok(not public.has_plus('00000000-0000-0000-0000-00000000000a'), 'alice starts on the free plan');
select tests.ok(not public.has_plus('00000000-0000-0000-0000-00000000000b'),
  'alice can''t find out whether someone else has Plus (or a trial)');
select tests.throws($$insert into public.subscriptions (user_id, status, plan) values ('00000000-0000-0000-0000-00000000000a', 'active', 'yearly')$$,
  'alice cannot write herself a subscription');
select tests.throws($$update public.subscriptions set user_id = '00000000-0000-0000-0000-00000000000a'$$,
  'alice cannot take over bob''s subscription');
select tests.throws($$insert into public.plus_trials (user_id, ends_at) values ('00000000-0000-0000-0000-00000000000a', now() + interval '10 years')$$,
  'alice cannot write herself a long trial');
select tests.ok((select count(*) from public.subscriptions) = 0, 'alice cannot see other people''s subscriptions');

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok(public.has_plus('00000000-0000-0000-0000-00000000000b'), 'an active subscription gives Plus');
select tests.ok((select plan from public.subscriptions) = 'yearly', 'bob sees his own subscription');
select tests.ok(public.supporter_badge('00000000-0000-0000-0000-00000000000b') = 'plus', 'bob gets the Plus badge');
select tests.ok(public.supporter_badge('00000000-0000-0000-0000-00000000000a') is null, 'alice gets no badge');

select tests.anon();
select tests.throws($$select public.has_plus('00000000-0000-0000-0000-00000000000b')$$, 'signed-out visitors cannot ask who has Plus');
select tests.ok(public.founding_spots_left() = 200, 'anyone can see how many founding spots are left');

-- ---------------------------------------------------------------------------
-- Subscription states, as the webhook writes them
-- ---------------------------------------------------------------------------
reset role;
update public.subscriptions set status = 'cancelled', ends_at = now() + interval '3 days' where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok(public.has_plus('00000000-0000-0000-0000-00000000000b'), 'a cancelled subscription keeps Plus until it ends');
update public.subscriptions set ends_at = now() - interval '1 day' where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not public.has_plus('00000000-0000-0000-0000-00000000000b'), 'Plus stops when a cancelled subscription ends');
update public.subscriptions set status = 'expired' where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok(not public.has_plus('00000000-0000-0000-0000-00000000000b'), 'an expired subscription gives no Plus');

update public.subscriptions set status = 'active', plan = 'founding', ends_at = null where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok(public.founding_spots_left() = 199, 'a founding member takes a spot');
update public.subscriptions set plan = 'yearly' where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok((select founding from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000b'),
  'founding members stay founding members after changing plan');
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok(public.supporter_badge('00000000-0000-0000-0000-00000000000b') = 'founding', 'a founding member gets the founding badge');

-- ---------------------------------------------------------------------------
-- Trials
-- ---------------------------------------------------------------------------
select tests.ok(t.ends > now() + interval '13 days' and t.ends < now() + interval '15 days', 'alice starts a 14-day trial')
  from (select public.start_plus_trial() as ends offset 0) t;
select tests.ok(public.has_plus('00000000-0000-0000-0000-00000000000a'), 'a trial gives Plus');
select tests.ok(public.supporter_badge('00000000-0000-0000-0000-00000000000a') is null, 'a trial gives no badge');
select tests.throws($$select public.start_plus_trial()$$, 'a trial can only be taken once');

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.throws($$select public.start_plus_trial()$$, 'subscribers don''t need a trial');

select tests.anon();
select tests.throws($$select public.start_plus_trial()$$, 'signed-out visitors cannot start a trial');

-- ---------------------------------------------------------------------------
-- Tags: 3 on the free plan, 10 with Plus, nothing taken away
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000c');
update public.user_books set tags = '{a,b,c}' where id = '20000000-0000-0000-0000-0000000000c1';
select tests.ok((select cardinality(tags) from public.user_books where id = '20000000-0000-0000-0000-0000000000c1') = 3,
  'carol can remove tags she had over the limit');
select tests.throws($$update public.user_books set tags = '{a,b,c,d}' where id = '20000000-0000-0000-0000-0000000000c1'$$,
  'the free plan stops a fourth tag');
select tests.throws($$insert into public.user_books (user_id, book_id, tags) values
  ('00000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000002', '{a,b,c,d}')$$,
  'the free plan stops a new copy arriving with four tags');

select tests.login('00000000-0000-0000-0000-00000000000a');
update public.user_books set tags = '{a,b,c,d,e,f}' where id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok((select cardinality(tags) from public.user_books where id = '20000000-0000-0000-0000-0000000000a1') = 6,
  'Plus (alice''s trial) allows more than 3 tags');

-- ---------------------------------------------------------------------------
-- Clubs: one of your own on the free plan
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.book_clubs) = 2, 'carol keeps both clubs she already had');
select tests.throws($$insert into public.book_clubs (name) values ('Carol''s third')$$, 'the free plan stops another club');

reset role;
update public.plus_trials set ends_at = now() - interval '1 second' where user_id = '00000000-0000-0000-0000-00000000000a';
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000d', 'dan@example.com', '{"username": "dan"}');
select tests.login('00000000-0000-0000-0000-00000000000d');
insert into public.book_clubs (name) values ('Dan''s club');
select tests.ok((select count(*) from public.book_clubs where owner_id = '00000000-0000-0000-0000-00000000000d') = 1,
  'the free plan can start one club');
select tests.throws($$insert into public.book_clubs (name) values ('Dan''s second')$$, 'but not a second');

reset role;
insert into public.subscriptions (user_id, status, plan, provider_subscription_id) values
  ('00000000-0000-0000-0000-00000000000d', 'active', 'monthly', 'sub_d');
select tests.login('00000000-0000-0000-0000-00000000000d');
insert into public.book_clubs (name) values ('Dan''s second');
select tests.ok((select count(*) from public.book_clubs where owner_id = '00000000-0000-0000-0000-00000000000d') = 2,
  'Plus can start more clubs');

-- ---------------------------------------------------------------------------
-- Spine colours
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000d');
update public.profiles set spine_theme = 'midnight' where id = '00000000-0000-0000-0000-00000000000d';
select tests.ok((select spine_theme from public.profiles where id = '00000000-0000-0000-0000-00000000000d') = 'midnight',
  'Plus can pick a spine colour theme');

select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.throws($$update public.profiles set spine_theme = 'pastel' where id = '00000000-0000-0000-0000-00000000000a'$$,
  'the free plan cannot pick a spine colour theme');
update public.profiles set display_name = 'Alice' where id = '00000000-0000-0000-0000-00000000000a';
select tests.ok((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'Alice',
  'other profile changes still work on the free plan');
select tests.login('00000000-0000-0000-0000-00000000000d');
select tests.throws($$update public.profiles set spine_theme = 'neon' where id = '00000000-0000-0000-0000-00000000000d'$$,
  'only known themes can be saved');

-- ---------------------------------------------------------------------------
-- Deleting an account
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000d');
select tests.throws($$select public.delete_my_account()$$, 'an account still being charged must cancel first');

select tests.login('00000000-0000-0000-0000-00000000000c');
select public.delete_my_account();
reset role;
select tests.ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000c'), 'deleting removes the sign-in');
select tests.ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000c'), 'and the profile');
select tests.ok(not exists (select 1 from public.user_books where user_id = '00000000-0000-0000-0000-00000000000c'), 'and every copy');
select tests.ok(not exists (select 1 from public.book_clubs where owner_id = '00000000-0000-0000-0000-00000000000c'), 'and the clubs they ran');
select tests.ok(exists (select 1 from public.books where id = '10000000-0000-0000-0000-000000000001'), 'the shared catalogue keeps the book');
select tests.ok(exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'nobody else is touched');

select tests.anon();
select tests.throws($$select public.delete_my_account()$$, 'signed-out visitors cannot delete anything');

-- ---------------------------------------------------------------------------
-- The webhook's save: event order and whose account a subscription lands on
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.throws($$select public.save_subscription_event('{"provider_subscription_id": "x", "user_id": "00000000-0000-0000-0000-00000000000a", "status": "active", "plan": "yearly"}')$$,
  'nobody can save a subscription from the app');
reset role;
select set_config('request.jwt.claim.sub', '', true);
create function tests.event(sub text, uid text, status text, at text) returns jsonb language sql as $$
  select jsonb_build_object('provider_subscription_id', sub, 'user_id', uid, 'status', status, 'plan', 'yearly',
    'renews_at', null, 'ends_at', null, 'provider_customer_id', '9', 'portal_url', null, 'provider_updated_at', at);
$$;
grant usage on schema tests to service_role;
grant execute on all functions in schema tests to service_role;
set role service_role;
select tests.ok(public.save_subscription_event(tests.event('sub_a', '00000000-0000-0000-0000-00000000000a', 'active', '2026-10-01T10:00:00Z')) = 'saved',
  'a new subscription is saved to the account in the checkout link');
select tests.ok(public.save_subscription_event(tests.event('sub_a', null, 'expired', '2026-10-05T10:00:00Z')) = 'saved',
  'later events find it by its subscription id');
select tests.ok(public.save_subscription_event(tests.event('sub_a', '00000000-0000-0000-0000-00000000000a', 'active', '2026-10-02T10:00:00Z')) = 'stale',
  'a late retry of an older event is skipped');
select tests.ok((select status from public.subscriptions where provider_subscription_id = 'sub_a') = 'expired',
  'so an old "active" can''t give Plus back after it expired');
select tests.ok(public.save_subscription_event(tests.event('sub_a', '00000000-0000-0000-0000-00000000000b', 'expired', '2026-10-06T10:00:00Z')) = 'saved',
  'an event naming another account is still saved');
select tests.ok((select user_id from public.subscriptions where provider_subscription_id = 'sub_a') = '00000000-0000-0000-0000-00000000000a',
  'but the subscription stays with the account it was first saved to');
select tests.ok(public.save_subscription_event(tests.event('sub_evil', '00000000-0000-0000-0000-00000000000d', 'active', '2026-10-06T10:00:00Z')) = 'kept',
  'a new subscription can''t replace a different one that is still being charged');
select tests.ok((select provider_subscription_id from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000d') <> 'sub_evil',
  'the account keeps its own subscription');
select tests.ok(public.save_subscription_event(tests.event('sub_new', '00000000-0000-0000-0000-00000000000a', 'active', '2026-10-07T10:00:00Z')) = 'saved',
  'once the old one has ended, a new subscription can be saved');
select tests.ok((select provider_subscription_id from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000a') = 'sub_new',
  'and it replaces the old one');
select tests.ok(public.save_subscription_event(tests.event('sub_lost', null, 'active', null)) = 'unknown',
  'an event for no known account changes nothing');
reset role;

rollback;
\echo 'All Plus tests passed.'
