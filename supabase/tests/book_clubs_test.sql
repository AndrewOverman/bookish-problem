-- Book club tests: owners invite friends and run polls, members vote, and nobody
-- outside the club sees any of it.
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

-- What the database holds, bypassing Row Level Security.
create function tests.member_count(club uuid) returns bigint
language sql security definer as $$
  select count(*) from public.book_club_members where club_id = club;
$$;
create function tests.vote_of(poll uuid, voter uuid) returns uuid
language sql security definer as $$
  select option_id from public.book_club_votes where poll_id = poll and user_id = voter;
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
--   alice <-> bob    accepted friends
--   alice <-> dave   accepted friends
--   alice  -> carol  pending
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}'),
  ('00000000-0000-0000-0000-00000000000d', 'dave@example.com',  '{"username": "dave"}');

insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000d', 'accepted'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'pending');

-- ---------------------------------------------------------------------------
-- Creating a club and setting its book
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
insert into public.book_clubs (id, name) values ('30000000-0000-0000-0000-000000000001', 'Tuesday readers');
select tests.ok((select owner_id from public.book_clubs) = '00000000-0000-0000-0000-00000000000a', 'the creator owns the club');
select tests.ok((select status from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000a') = 'joined',
  'the creator is its first member');

update public.book_clubs set book_work_key = 'OL1W', book_title = 'Dune', book_authors = '{Frank Herbert}',
  reading_starts = '2026-10-17', reading_ends = '2026-11-14';
select tests.ok((select book_title from public.book_clubs) = 'Dune', 'the owner sets the book and dates');
select tests.throws($$update public.book_clubs set book_cover_url = 'https://tracker.example.com/pixel.gif'$$,
  'club covers must come from the known cover services');
update public.book_clubs set book_cover_url = 'https://covers.openlibrary.org/b/id/1-M.jpg';
select tests.ok((select book_cover_url from public.book_clubs) like 'https://covers.openlibrary.org/%',
  'an Open Library cover is fine');
select tests.throws($$update public.book_clubs set reading_starts = '2026-12-01'$$, 'reading cannot end before it starts');
select tests.throws($$update public.book_clubs set reading_ends = null$$, 'a book needs an end date');
select tests.throws($$insert into public.book_clubs (name) values ('  ')$$, 'a club needs a name');
select tests.throws($$insert into public.book_clubs (name, owner_id) values ('Fake', '00000000-0000-0000-0000-00000000000b')$$,
  'nobody can create a club in someone else''s name');
select tests.throws($$update public.book_clubs set owner_id = '00000000-0000-0000-0000-00000000000b'$$,
  'ownership cannot be handed over');

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
insert into public.book_club_members (club_id, user_id) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'),
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d');
select tests.ok(tests.member_count('30000000-0000-0000-0000-000000000001') = 3, 'the owner invites friends');
select tests.throws($$insert into public.book_club_members (club_id, user_id) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c')$$,
  'only accepted friends can be invited');
select tests.throws($$insert into public.book_club_members (club_id, user_id, status) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'joined')$$,
  'nobody can be added as joined without saying yes');

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok((select name from public.book_clubs) = 'Tuesday readers', 'an invited friend sees the club');
select tests.ok((select count(*) from public.book_club_members) = 3, 'an invited friend sees who is in it');
select tests.throws($$insert into public.book_club_members (club_id, user_id) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a')$$,
  'members cannot invite people');
update public.book_clubs set name = 'Bob''s club';
select tests.ok((select name from public.book_clubs) = 'Tuesday readers', 'members cannot rename the club');
update public.book_club_members set status = 'joined' where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok((select status from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000b') = 'joined',
  'an invited friend can join');
update public.book_club_members set status = 'joined' where user_id = '00000000-0000-0000-0000-00000000000d';
select tests.ok((select status from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000d') = 'invited',
  'nobody can accept someone else''s invitation');
delete from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000d';
select tests.ok(tests.member_count('30000000-0000-0000-0000-000000000001') = 3, 'members cannot remove other members');

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.book_clubs) = 0, 'people outside the club cannot see it');
select tests.ok((select count(*) from public.book_club_members) = 0, 'people outside the club cannot see its members');

-- ---------------------------------------------------------------------------
-- Polls
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.throws($$select public.create_club_poll('30000000-0000-0000-0000-000000000001', 'Next?', now() + interval '3 days',
  '[{"title": "Only one"}]')$$, 'a poll needs at least 2 books');
select tests.throws($$select public.create_club_poll('30000000-0000-0000-0000-000000000001', 'Next?', now() + interval '3 days',
  '[{"title": "1"}, {"title": "2"}, {"title": "3"}, {"title": "4"}, {"title": "5"}, {"title": "6"}]')$$,
  'a poll has at most 5 books');
select tests.throws($$select public.create_club_poll('30000000-0000-0000-0000-000000000001', 'Next?', now() - interval '1 day',
  '[{"title": "1"}, {"title": "2"}]')$$, 'a poll cannot close in the past');

create temporary table poll as
  select public.create_club_poll('30000000-0000-0000-0000-000000000001', '', now() + interval '3 days',
    '[{"work_key": "OL2W", "title": "Emma", "authors": ["Jane Austen"]}, {"work_key": "OL3W", "title": "Beloved", "authors": ["Toni Morrison"]}]'
  ) as id;
grant select on poll to authenticated;
select tests.ok((select question from public.book_club_polls) = 'What should we read next?', 'a blank question gets the default');
select tests.ok((select array_agg(title order by position) from public.book_club_poll_options) = '{Emma,Beloved}',
  'the books are kept in the order they were added');
select tests.ok((select authors from public.book_club_poll_options where title = 'Emma') = '{Jane Austen}', 'authors are kept');

insert into public.book_club_poll_options (poll_id, position, title) select id, 2, 'Middlemarch' from poll;
insert into public.book_club_poll_options (poll_id, position, title) select id, 3, 'Ulysses' from poll;
insert into public.book_club_poll_options (poll_id, position, title) select id, 4, 'Persuasion' from poll;
select tests.throws($$insert into public.book_club_poll_options (poll_id, position, title) select id, 5, 'Too many' from poll$$,
  'a sixth book cannot be added later');

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok((select count(*) from public.book_club_poll_options) = 5, 'members see the poll''s books');
select tests.throws($$select public.create_club_poll('30000000-0000-0000-0000-000000000001', 'Mine', now() + interval '1 day',
  '[{"title": "1"}, {"title": "2"}]')$$, 'only the owner starts polls');

select public.cast_club_vote((select id from poll), (select id from public.book_club_poll_options where title = 'Emma'));
select tests.ok(tests.vote_of((select id from poll), '00000000-0000-0000-0000-00000000000b') =
  (select id from public.book_club_poll_options where title = 'Emma'), 'a member votes');
select public.cast_club_vote((select id from poll), (select id from public.book_club_poll_options where title = 'Beloved'));
select tests.ok((select count(*) from public.book_club_votes) = 1, 'voting again changes the vote rather than adding one');
select tests.ok(tests.vote_of((select id from poll), '00000000-0000-0000-0000-00000000000b') =
  (select id from public.book_club_poll_options where title = 'Beloved'), 'the new choice is kept');
select tests.throws($$insert into public.book_club_votes (poll_id, user_id, option_id)
  select id, '00000000-0000-0000-0000-00000000000a', (select id from public.book_club_poll_options where title = 'Emma') from poll$$,
  'nobody can vote for someone else');

select tests.login('00000000-0000-0000-0000-00000000000d');
select tests.ok((select count(*) from public.book_club_polls) = 0, 'invited friends who haven''t joined don''t see polls');
select tests.throws($$select public.cast_club_vote((select id from poll), '00000000-0000-0000-0000-000000000000')$$,
  'invited friends who haven''t joined cannot vote');

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.book_club_votes) = 0, 'people outside the club cannot see votes');

-- Closing time passes.
reset role;
update public.book_club_polls set closes_at = now() - interval '1 minute';
select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.throws($$select public.cast_club_vote((select id from poll), (select id from public.book_club_poll_options where title = 'Emma'))$$,
  'votes cannot change after the poll closes');
delete from public.book_club_votes;
select tests.ok(tests.vote_of((select id from poll), '00000000-0000-0000-0000-00000000000b') is not null,
  'votes cannot be taken back after the poll closes');

-- ---------------------------------------------------------------------------
-- Rounds, discussion, check-ins, ratings, meetings and member settings
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
create temporary table first_round as select book_round as id from public.book_clubs;
grant select on first_round to authenticated;
select tests.ok((select id from first_round) is not null, 'setting a book starts a round');
update public.book_clubs set reading_ends = '2026-11-20';
select tests.ok((select book_round from public.book_clubs) = (select id from first_round), 'new dates keep the same round');
select tests.throws($$update public.book_clubs set book_round = gen_random_uuid()$$, 'the app cannot set the round');

update public.book_clubs set meeting_at = '2026-11-21 19:00+00', meeting_place = 'Joe''s Café';
select tests.ok((select meeting_place from public.book_clubs) = 'Joe''s Café', 'the owner sets when and where to meet');

select tests.login('00000000-0000-0000-0000-00000000000b');
insert into public.book_club_posts (club_id, book_round, body)
  select '30000000-0000-0000-0000-000000000001', id, 'Loving the sandworms' from first_round;
select tests.ok((select count(*) from public.book_club_posts) = 1, 'a member posts in the discussion');
select tests.throws($$insert into public.book_club_posts (club_id, book_round, body)
  values ('30000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Wrong book')$$, 'posts go on the current book only');
select tests.throws($$insert into public.book_club_posts (club_id, book_round, body)
  select '30000000-0000-0000-0000-000000000001', id, '   ' from first_round$$, 'a post needs some text');
select public.set_club_progress('30000000-0000-0000-0000-000000000001', 40);
select public.set_club_progress('30000000-0000-0000-0000-000000000001', 55);
select tests.ok((select percent from public.book_club_progress) = 55, 'checking in again updates the member''s progress');
select tests.throws($$select public.set_club_progress('30000000-0000-0000-0000-000000000001', 101)$$, 'progress is at most 100%');
select tests.throws($$select public.rate_club_book('30000000-0000-0000-0000-000000000001', 4)$$,
  'the book cannot be rated before the reading window ends');
update public.book_club_members set auto_add = false, added_round = (select id from first_round)
  where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok((select auto_add from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000b') = false,
  'a member turns off adding club books to their library');
update public.book_club_members set auto_add = false where user_id = '00000000-0000-0000-0000-00000000000a';
select tests.ok((select auto_add from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000a'),
  'nobody changes someone else''s settings');
update public.book_clubs set meeting_place = 'My house';
select tests.ok((select meeting_place from public.book_clubs) = 'Joe''s Café', 'members cannot change the meeting');

select tests.login('00000000-0000-0000-0000-00000000000d');
select tests.ok((select count(*) from public.book_club_posts) = 0, 'invited friends who haven''t joined don''t see the discussion');
select tests.ok((select count(*) from public.book_club_progress) = 0, 'invited friends who haven''t joined don''t see check-ins');
select tests.throws($$select public.set_club_progress('30000000-0000-0000-0000-000000000001', 10)$$,
  'invited friends who haven''t joined cannot check in');

-- The reading window ends.
reset role;
update public.book_clubs set reading_starts = current_date - 10, reading_ends = current_date;
select tests.login('00000000-0000-0000-0000-00000000000b');
select public.rate_club_book('30000000-0000-0000-0000-000000000001', 4);
select public.rate_club_book('30000000-0000-0000-0000-000000000001', 5);
select tests.ok((select rating from public.book_club_ratings) = 5, 'members rate the book on its last day, and can change it');
select tests.throws($$select public.rate_club_book('30000000-0000-0000-0000-000000000001', 6)$$, 'ratings are 1 to 5 stars');
delete from public.book_club_posts;
select tests.ok((select count(*) from public.book_club_posts) = 0, 'members delete their own posts');

select tests.login('00000000-0000-0000-0000-00000000000a');
update public.book_clubs set book_work_key = 'OL2W', book_title = 'Emma', book_authors = '{Jane Austen}',
  reading_starts = current_date, reading_ends = current_date + 30;
select tests.ok((select book_round from public.book_clubs) <> (select id from first_round), 'a new book starts a new round');
select tests.ok((select book_title from public.book_club_past_books) = 'Dune', 'the old book goes to the club''s history');
select tests.ok((select count(*) from public.book_club_ratings where book_round = (select id from first_round)) = 1,
  'ratings stay with the book they were for');
select tests.ok((select count(*) from public.book_club_progress where book_round = (select book_round from public.book_clubs)) = 0,
  'check-ins start fresh on the new book');

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.book_club_past_books) = 0, 'people outside the club cannot see its history');
select tests.ok((select count(*) from public.book_club_ratings) = 0, 'people outside the club cannot see ratings');

-- ---------------------------------------------------------------------------
-- Leaving and deleting
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
delete from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000a';
select tests.ok(tests.member_count('30000000-0000-0000-0000-000000000001') = 3, 'the owner cannot leave their own club');
delete from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000d';
select tests.ok(tests.member_count('30000000-0000-0000-0000-000000000001') = 2, 'the owner can remove someone');

select tests.login('00000000-0000-0000-0000-00000000000b');
delete from public.book_clubs;
reset role;
select tests.ok((select count(*) from public.book_clubs) = 1, 'members cannot delete the club');
select tests.login('00000000-0000-0000-0000-00000000000b');
delete from public.book_club_members where user_id = '00000000-0000-0000-0000-00000000000b';
select tests.ok((select count(*) from public.book_clubs) = 0, 'a member can leave');

select tests.anon();
select tests.throws($$select * from public.book_clubs$$, 'signed-out visitors cannot read clubs');

select tests.login('00000000-0000-0000-0000-00000000000a');
delete from public.book_clubs;
reset role;
select tests.ok(not exists (select 1 from public.book_club_polls), 'deleting a club deletes its polls');
select tests.ok(not exists (select 1 from public.book_club_members), 'deleting a club deletes its members');

rollback;
\echo 'All book club tests passed.'
