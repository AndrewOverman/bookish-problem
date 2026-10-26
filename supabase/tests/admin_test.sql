-- Admin dashboard tests: only admins see everyone's accounts, numbers, clubs and errors,
-- or change someone's profile; anyone can report an error, as themselves.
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

-- The error log as the database sees it (bypassing Row Level Security).
create function tests.errors() returns setof public.app_errors
language sql security definer as $$
  select * from public.app_errors;
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- Alice is the admin; Bob and Carol are regular readers.
insert into auth.users (id, email, raw_user_meta_data, created_at, last_sign_in_at, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}', now() - interval '90 days', now(), now()),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}',   now() - interval '3 days', now() - interval '2 days', now()),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}', now() - interval '1 day', null, null);
insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000000a');

insert into public.books (id, isbn13, title, authors, page_count) values
  ('10000000-0000-0000-0000-000000000001', '9780141439518', 'Pride and Prejudice', '{Jane Austen}', 400),
  ('10000000-0000-0000-0000-000000000002', '9780140449136', 'Crime and Punishment', '{Fyodor Dostoevsky}', 600);
-- Carol added her own row for the same ISBN, as everyone does since migration 0013.
insert into public.books (id, isbn13, title, authors, page_count, added_by) values
  ('10000000-0000-0000-0000-000000000003', '9780141439518', 'Pride & Prejudice', '{Jane Austen}', 432, '00000000-0000-0000-0000-00000000000c');
insert into public.user_books (user_id, book_id, shelf, reading_status, finished_at, rating) values
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'library', 'read', '2026-03-02', 5),
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002', 'library', 'reading', null, null),
  ('00000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000003', 'library', 'want_to_read', null, null),
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'wishlist', 'want_to_read', null, null);
insert into public.subscriptions (user_id, status, plan) values ('00000000-0000-0000-0000-00000000000b', 'active', 'monthly');
insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'accepted');
insert into public.book_clubs (id, owner_id, name, book_title, reading_starts, reading_ends) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Tuesday readers', 'Emma', current_date, current_date + 30);
insert into public.book_club_members (club_id, user_id, status) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'invited');

-- ---------------------------------------------------------------------------
-- Reporting errors
-- ---------------------------------------------------------------------------
select tests.anon();
insert into public.app_errors (kind, message, screen, platform) values ('uncaught', 'Sign-in page broke', '/sign-in', 'web');
select tests.ok((select user_id is null from tests.errors() where message = 'Sign-in page broke'),
  'signed-out visitors can report an error, without a name on it');
select tests.throws($$select * from public.app_errors$$, 'signed-out visitors can''t read the error log');

select tests.login('00000000-0000-0000-0000-00000000000b');
insert into public.app_errors (message, screen, platform, context) values ('Couldn''t save', '/book/1', 'ios', '{"action": "rate"}');
select tests.ok((select user_id from tests.errors() where message = 'Couldn''t save') = '00000000-0000-0000-0000-00000000000b',
  'a signed-in report is always in the reporter''s name');
select tests.throws($$insert into public.app_errors (user_id, message) values ('00000000-0000-0000-0000-00000000000c', 'framed')$$,
  'nobody can report an error in someone else''s name');
select tests.throws($$insert into public.app_errors (message, created_at) values ('old', now() - interval '1 year')$$,
  'nobody can backdate a report');
select tests.throws($$insert into public.app_errors (message, kind) values ('x', 'fatal')$$,
  'reports are a crash, an uncaught error, or one the app showed');
select tests.ok(not exists (select 1 from public.app_errors), 'regular users can''t read the error log');
delete from public.app_errors;
select tests.ok((select count(*) from tests.errors()) = 2, 'regular users can''t clear the error log');

do $$
begin
  for i in 1..30 loop
    insert into public.app_errors (message) values ('Spam ' || i);
  end loop;
end;
$$;
select tests.ok((select count(*) from tests.errors() where message like 'Spam %') = 19,
  'past 20 reports a minute, extra reports from one person are dropped quietly');

-- ---------------------------------------------------------------------------
-- Regular users get nothing from the admin functions
-- ---------------------------------------------------------------------------
select tests.ok(not public.is_admin(), 'a regular user isn''t an admin');
select tests.throws($$select public.admin_app_stats()$$, 'regular users can''t see app statistics');
select tests.throws($$select * from public.admin_list_users()$$, 'regular users can''t list every account');
select tests.throws($$select public.admin_user_detail('00000000-0000-0000-0000-00000000000c')$$,
  'regular users can''t see someone else''s account details');
select tests.throws($$select * from public.admin_list_clubs()$$, 'regular users can''t list every club');
select tests.throws($$select public.admin_club_detail('20000000-0000-0000-0000-000000000001')$$,
  'regular users can''t open a club''s admin view');
select tests.throws($$select * from public.admin_error_groups(now() - interval '7 days')$$,
  'regular users can''t see the most common errors');
select tests.throws($$select public.admin_update_profile('00000000-0000-0000-0000-00000000000c', 'hacked', null)$$,
  'regular users can''t change someone else''s profile');
select tests.throws($$select public.admin_set_admin('00000000-0000-0000-0000-00000000000b', true)$$,
  'regular users can''t make themselves admin');
select tests.throws($$insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000000b')$$,
  'regular users can''t add themselves to the admin list');
select tests.throws($$select * from public.app_admins$$, 'regular users can''t read the admin list');
select tests.throws($$select public.require_admin()$$, 'the admin check itself isn''t callable over the API');
select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok(not public.has_plus('00000000-0000-0000-0000-00000000000b'), 'regular users still can''t find out who else has Plus');

select tests.anon();
select tests.throws($$select public.admin_app_stats()$$, 'signed-out visitors can''t call admin functions');

-- ---------------------------------------------------------------------------
-- What an admin sees
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok(public.is_admin(), 'an admin is an admin');

select tests.ok((select (s ->> 'users')::int = 3 and (s ->> 'new_users_7d')::int = 2 and (s ->> 'active_users_7d')::int = 2
  and (s ->> 'unconfirmed_users')::int = 1 and (s ->> 'plus_members')::int = 1 and (s ->> 'paying_subscribers')::int = 1 and (s ->> 'library_copies')::int = 3 and (s ->> 'wishlist_items')::int = 1
  and (s ->> 'books_read')::int = 1 and (s ->> 'friendships')::int = 1 and (s ->> 'clubs')::int = 1
  and (s ->> 'club_members')::int = 1 and (s ->> 'club_invites')::int = 1 and (s ->> 'errors_24h')::int = 21
  and (s -> 'status_counts' ->> 'reading')::int = 1
  and jsonb_array_length(s -> 'signups_by_month') = 12
  and (s ->> 'editions')::int = 2
  and (s -> 'top_books' -> 0 ->> 'title') = 'Pride and Prejudice' and (s -> 'top_books' -> 0 ->> 'owners')::int = 2
  and (s -> 'top_wished' -> 0 ->> 'title') = 'Crime and Punishment'
  from public.admin_app_stats() s), 'admins see app-wide totals, monthly signups and the most-owned books');
select tests.ok((select jsonb_array_length(s -> 'top_books') = 2 from public.admin_app_stats() s),
  'everyone''s own rows for one ISBN count as one book');

select tests.ok((select count(*) from public.admin_list_users()) = 3, 'admins see every account');
select tests.ok((select email = 'bob@example.com' and library_count = 2 and read_count = 1 and reading_count = 1
  and friends_count = 1 and clubs_count = 1 and errors_7d = 20 and not is_admin and has_plus
  from public.admin_list_users() where username = 'bob'), 'each account comes with its email and numbers');
select tests.ok((select is_admin from public.admin_list_users() where username = 'alice'), 'admins are marked as admins');

select tests.ok((select (d -> 'user' ->> 'username') = 'bob' and (d ->> 'pages_read')::int = 400
  and (d ->> 'average_rating')::numeric = 5 and (d -> 'finished_by_year' -> 0 ->> 'year')::int = 2026
  and jsonb_array_length(d -> 'friends') = 1 and (d -> 'clubs' -> 0 ->> 'owner')::boolean
  and jsonb_array_length(d -> 'recent_errors') = 10 and jsonb_array_length(d -> 'recent_books') = 2
  from public.admin_user_detail('00000000-0000-0000-0000-00000000000b') d),
  'admins see one person''s reading, friends, clubs and recent errors');
select tests.throws($$select public.admin_user_detail('00000000-0000-0000-0000-0000000000ff')$$, 'an unknown user is an error');

select tests.ok((select members = 1 and invited = 1 and owner_username = 'bob' from public.admin_list_clubs()),
  'admins see every club with its owner and member counts');
select tests.ok((select jsonb_array_length(d -> 'members') = 2 and (d -> 'members' -> 0 ->> 'owner')::boolean
  and (d -> 'members' -> 1 ->> 'status') = 'invited'
  from public.admin_club_detail('20000000-0000-0000-0000-000000000001') d),
  'admins see a club''s members and invitations, owner first');

select tests.ok((select count(*) from public.app_errors) = 21, 'admins read the whole error log');
select tests.ok((select occurrences = 1 and people = 1 from public.admin_error_groups(now() - interval '1 day')
  where message = 'Couldn''t save'), 'admins see how often each error happened and to how many people');
delete from public.app_errors where message like 'Spam %';
select tests.ok((select count(*) from tests.errors()) = 2, 'admins can clear errors');

select public.admin_update_profile('00000000-0000-0000-0000-00000000000c', '  Carol_R ', '  Carol R.  ');
select tests.ok((select username = 'carol_r' and display_name = 'Carol R.' from public.profiles
  where id = '00000000-0000-0000-0000-00000000000c'), 'admins can rename someone, tidied like the app does');
select tests.throws($$select public.admin_update_profile('00000000-0000-0000-0000-00000000000c', 'bob', null)$$,
  'a username that''s taken is still refused');
select tests.throws($$select public.admin_update_profile('00000000-0000-0000-0000-00000000000c', 'no spaces!', null)$$,
  'a malformed username is still refused');

select tests.throws($$select public.admin_set_admin('00000000-0000-0000-0000-00000000000a', false)$$,
  'the last admin can''t be removed');
select public.admin_set_admin('00000000-0000-0000-0000-00000000000b', true);
select tests.ok((select is_admin from public.admin_list_users() where username = 'bob'), 'admins can make someone an admin');
select public.admin_set_admin('00000000-0000-0000-0000-00000000000a', false);
select tests.ok(not public.is_admin(), 'an admin can step down while another admin remains');

rollback;
\echo 'All admin tests passed.'
