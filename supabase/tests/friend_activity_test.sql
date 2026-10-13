-- Friend activity tests: which status changes become news, who can read it, and how
-- "since you last looked" works.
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

-- Events by a user on a book, as the database sees them (bypassing Row Level Security).
create function tests.events(owner uuid, book uuid) returns text[]
language sql security definer as $$
  select coalesce(array_agg(a.kind::text order by a.kind), '{}')
  from public.friend_activity a join public.user_books ub on ub.id = a.user_book_id
  where a.user_id = owner and ub.book_id = book;
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
--   alice <-> bob    accepted friends
--   alice  -> carol  pending
--   erin             knows nobody
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}'),
  ('00000000-0000-0000-0000-00000000000e', 'erin@example.com',  '{"username": "erin"}');

insert into public.books (id, isbn13, title, authors) values
  ('10000000-0000-0000-0000-000000000001', '9780141439518', 'Pride and Prejudice', '{Jane Austen}'),
  ('10000000-0000-0000-0000-000000000002', '9780451524935', '1984', '{George Orwell}'),
  ('10000000-0000-0000-0000-000000000003', '9780547928227', 'The Hobbit', '{J.R.R. Tolkien}');

insert into public.user_books (id, user_id, book_id, reading_status) values
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'want_to_read'),
  ('20000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002', 'want_to_read'),
  ('20000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000003', 'read'),
  ('20000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', 'want_to_read'),
  ('20000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-000000000001', 'want_to_read');

insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'pending');

-- ---------------------------------------------------------------------------
-- Which changes become news
-- ---------------------------------------------------------------------------
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000003') = '{}',
  'adding a book that is already Read is not news');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001') = '{started}',
  'moving a book to Reading records "started"');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'read' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001') = '{started,finished}',
  'moving it to Read records "finished"');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001') = '{started}',
  'taking Read back removes "finished"');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'want_to_read' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001') = '{}',
  'going back to Want to read removes "started"');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b1';
update public.user_books set notes = 'Loving it', finished_at = '2020-01-01' where id = '20000000-0000-0000-0000-0000000000b1';
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok((select count(*) from public.friend_activity where user_book_id = '20000000-0000-0000-0000-0000000000b1') = 1,
  'notes, dates and repeating the same status add nothing');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'did_not_finish' where id = '20000000-0000-0000-0000-0000000000b1';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001') = '{started}',
  'Did not finish keeps "started" and adds nothing');

-- ---------------------------------------------------------------------------
-- Nobody can write or change events by hand
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.throws($$insert into public.friend_activity (user_id, user_book_id, book_id, kind) values
  ('00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', 'finished')$$,
  'bob cannot insert his own event');
select tests.throws($$update public.friend_activity set happened_at = now()$$, 'bob cannot change events');
select tests.throws($$delete from public.friend_activity$$, 'bob cannot delete events directly');
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.throws($$insert into public.friend_activity (user_id, user_book_id, book_id, kind) values
  ('00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', 'finished')$$,
  'alice cannot post news in bob''s name');
select tests.throws($$select public.record_friend_activity()$$, 'the trigger function cannot be called directly');
reset role;

-- ---------------------------------------------------------------------------
-- Who can read events
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.friend_activity) = 1, 'alice reads her friend bob''s events');
select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.friend_activity) = 0, 'carol (pending) reads nothing');
select tests.login('00000000-0000-0000-0000-00000000000e');
select tests.ok((select count(*) from public.friend_activity) = 0, 'erin (a stranger) reads nothing');
select tests.anon();
select tests.throws($$select count(*) from public.friend_activity$$, 'signed-out visitors cannot read events');
select tests.throws($$select * from public.take_friend_activity()$$, 'signed-out visitors cannot take news');
reset role;

-- ---------------------------------------------------------------------------
-- Since you last looked
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.take_friend_activity()) = 0, 'the first look only starts the clock');
select tests.ok((select seen_at from public.activity_settings) is not null, 'and saves when alice last looked');
select tests.ok((select count(*) from public.activity_settings) = 1, 'alice sees only her own settings row');

-- Pretend alice last looked an hour ago, before bob started and finished his books.
reset role;
update public.activity_settings set seen_at = now() - interval '1 hour' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.friend_activity set happened_at = now() - interval '10 minutes';
select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'read' where id = '20000000-0000-0000-0000-0000000000b2';
reset role;
update public.friend_activity set happened_at = now() - interval '5 minutes' where kind = 'finished';

select tests.login('00000000-0000-0000-0000-00000000000a');
create temp table took as select * from public.take_friend_activity();
select tests.ok((select count(*) from took) = 2, 'alice gets bob''s two events since she last looked');
select tests.ok((select book_title from took order by happened_at desc limit 1) = '1984'
  and (select kind from took order by happened_at desc limit 1) = 'finished'
  and (select friend_username from took limit 1) = 'bob',
  'newest first, with the friend and the book');
select tests.ok((select count(*) from public.take_friend_activity()) = 0, 'the same news is not shown twice');

reset role;
update public.activity_settings set seen_at = now() - interval '30 days' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.friend_activity set happened_at = now() - interval '20 days';
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.take_friend_activity()) = 0, 'news older than 14 days is skipped');
reset role;

-- ---------------------------------------------------------------------------
-- Sharing switch, unfriending, removing a book
-- ---------------------------------------------------------------------------
update public.friend_activity set happened_at = now();
select tests.login('00000000-0000-0000-0000-00000000000b');
insert into public.activity_settings (share) values (false)
  on conflict (user_id) do update set share = excluded.share;
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.friend_activity) = 0, 'turning sharing off takes back bob''s events');
select tests.login('00000000-0000-0000-0000-00000000000b');
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b3';
reset role;
select tests.ok(tests.events('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000003') = '{}',
  'with sharing off, nothing new is recorded');

select tests.login('00000000-0000-0000-0000-00000000000a');
update public.activity_settings set share = true where user_id = '00000000-0000-0000-0000-00000000000b';
reset role;
select tests.ok((select share from public.activity_settings where user_id = '00000000-0000-0000-0000-00000000000b') = false,
  'alice cannot turn bob''s sharing back on');

select tests.login('00000000-0000-0000-0000-00000000000b');
update public.activity_settings set share = true;
update public.user_books set reading_status = 'reading' where id = '20000000-0000-0000-0000-0000000000b2';
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.friend_activity) = 1, 'turning it back on records new events');

reset role;
delete from public.friendships;
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.friend_activity) = 0, 'unfriending hides everything at once');

select tests.login('00000000-0000-0000-0000-00000000000b');
delete from public.user_books where id = '20000000-0000-0000-0000-0000000000b2';
reset role;
select tests.ok(not exists (select 1 from public.friend_activity where user_book_id = '20000000-0000-0000-0000-0000000000b2'),
  'removing a book removes its events');

rollback;
\echo 'All friend activity tests passed.'
