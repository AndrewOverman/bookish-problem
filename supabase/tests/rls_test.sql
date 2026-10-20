-- Row Level Security tests: who can read and change libraries, wishlists,
-- friendships, profiles and the shared book catalogue.
--
-- Run with `npm run test:db` (see README). Everything happens in one transaction
-- that is rolled back, so nothing is left behind.

\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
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

-- Passes when running `statement` raises an error.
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

-- Act as a signed-in user, or as a visitor who isn't signed in.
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
-- People and their shelves
--   alice <-> bob    accepted friends
--   alice  -> carol  pending (alice asked, carol hasn't answered)
--   dave   -> bob    pending (dave asked, bob hasn't answered)
--   erin             knows nobody
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}'),
  ('00000000-0000-0000-0000-00000000000d', 'dave@example.com',  '{"username": "dave"}'),
  ('00000000-0000-0000-0000-00000000000e', 'erin@example.com',  '{}');

insert into public.books (id, isbn13, title, authors) values
  ('10000000-0000-0000-0000-000000000001', '9780141439518', 'Pride and Prejudice', '{Jane Austen}'),
  ('10000000-0000-0000-0000-000000000002', '9780451524935', '1984', '{George Orwell}');

insert into public.user_books (id, user_id, book_id, shelf, reading_status) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'library', 'reading'),
  ('20000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'wishlist', 'want_to_read'),
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'library', 'read'),
  ('20000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000002', 'library', 'read'),
  ('20000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-000000000002', 'library', 'read'),
  ('20000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-000000000001', 'library', 'read');

insert into public.friendships (id, requester_id, addressee_id, status) values
  ('30000000-0000-0000-0000-0000000000ab', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
  ('30000000-0000-0000-0000-0000000000ac', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'pending'),
  ('30000000-0000-0000-0000-0000000000db', '00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 'pending');

-- ---------------------------------------------------------------------------
-- Sign-up creates a profile
-- ---------------------------------------------------------------------------
select tests.ok((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'alice',
  'sign-up creates a profile with the chosen username');
select tests.ok((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000e') ~ '^user_[0-9a-f]{10}$',
  'sign-up without a username gets a generated one');

-- ---------------------------------------------------------------------------
-- Visitors who aren't signed in see nothing
-- ---------------------------------------------------------------------------
select tests.anon();
select tests.ok((select count(*) from public.user_books) = 0, 'anon cannot read any shelf');
select tests.ok((select count(*) from public.profiles) = 0, 'anon cannot read profiles');
select tests.ok((select count(*) from public.friendships) = 0, 'anon cannot read friendships');
select tests.ok((select count(*) from public.books) = 0, 'anon cannot read the catalogue');
select tests.throws($$insert into public.books (title) values ('Spam')$$, 'anon cannot add to the catalogue');
reset role;

-- ---------------------------------------------------------------------------
-- Reading libraries and wishlists
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.user_books where user_id = auth.uid()) = 2,
  'alice reads her own library and wishlist');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000b') = 1,
  'alice reads her accepted friend bob''s shelf');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000c') = 0,
  'alice cannot read carol''s shelf while her request is pending');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000e') = 0,
  'alice cannot read a stranger''s shelf');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000a') = 2,
  'friendship works both ways: bob reads alice''s shelf and wishlist');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000d') = 0,
  'bob cannot read dave''s shelf while dave''s request is pending');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000a') = 0,
  'carol cannot read alice''s shelf before accepting');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000e');
select tests.ok((select count(*) from public.user_books) = 1, 'a user with no friends sees only their own shelf');
reset role;

-- ---------------------------------------------------------------------------
-- Changing shelves: only your own
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.throws($$insert into public.user_books (user_id, book_id) values
    ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002')$$,
  'alice cannot add a book to bob''s shelf');
update public.user_books set notes = 'hacked' where id = '20000000-0000-0000-0000-0000000000b1';
delete from public.user_books where id = '20000000-0000-0000-0000-0000000000b1';
select tests.throws($$update public.user_books set user_id = '00000000-0000-0000-0000-00000000000b'
    where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'alice cannot move her copy onto bob''s shelf');
update public.user_books set reading_status = 'read' where id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok((select reading_status from public.user_books where id = '20000000-0000-0000-0000-0000000000a1') = 'read',
  'alice can update her own copy');
insert into public.user_books (user_id, book_id, shelf)
  values (auth.uid(), '10000000-0000-0000-0000-000000000001', 'wishlist')
  on conflict (user_id, book_id) do update set shelf = excluded.shelf;
select tests.ok((select shelf from public.user_books where id = '20000000-0000-0000-0000-0000000000a1') = 'wishlist',
  'alice can move her copy between library and wishlist (upsert)');
update public.user_books set tags = '{signed,"book club"}' where id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok((select tags from public.user_books where id = '20000000-0000-0000-0000-0000000000a1') = '{signed,"book club"}',
  'alice can tag her own copy');
update public.user_books set tags = '{hacked}' where id = '20000000-0000-0000-0000-0000000000b1';
select tests.throws($$update public.user_books set tags = '{""}' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'tags cannot be empty');
select tests.throws($$update public.user_books set tags = array[repeat('x', 31)] where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'tags are at most 30 characters');
select tests.throws($$update public.user_books set tags = array_fill('t'::text, array[11]) where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'a copy has at most 10 tags');
select tests.throws($$update public.user_books set tags = array[null::text] where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'tags cannot be null');
reset role;
select tests.ok((select tags = '{}' from public.user_books where id = '20000000-0000-0000-0000-0000000000b1'),
  'alice cannot tag bob''s copy');
select tests.ok((select notes is null from public.user_books where id = '20000000-0000-0000-0000-0000000000b1'),
  'alice''s update to bob''s copy changed nothing');
select tests.ok(exists (select 1 from public.user_books where id = '20000000-0000-0000-0000-0000000000b1'),
  'alice''s delete of bob''s copy removed nothing');

-- ---------------------------------------------------------------------------
-- Friend requests
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000e');
select tests.ok((select count(*) from public.friendships) = 0, 'erin cannot see other people''s friendships');
select tests.throws($$insert into public.friendships (requester_id, addressee_id) values
    ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a')$$,
  'erin cannot send a request on someone else''s behalf');
select tests.throws($$insert into public.friendships (requester_id, addressee_id, status) values
    (auth.uid(), '00000000-0000-0000-0000-00000000000a', 'accepted')$$,
  'erin cannot create an already-accepted friendship');
select tests.throws($$insert into public.friendships (requester_id, addressee_id) values (auth.uid(), auth.uid())$$,
  'erin cannot friend herself');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), '00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.friendships) = 1, 'erin can send a friend request');
select tests.throws($$insert into public.friendships (requester_id, addressee_id) values
    ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000c')$$,
  'a second request to the same person is rejected');
delete from public.friendships where id = '30000000-0000-0000-0000-0000000000ab';
reset role;
select tests.ok(exists (select 1 from public.friendships where id = '30000000-0000-0000-0000-0000000000ab'),
  'erin cannot delete alice and bob''s friendship');

select tests.login('00000000-0000-0000-0000-00000000000a');
update public.friendships set status = 'accepted' where id = '30000000-0000-0000-0000-0000000000ac';
reset role;
select tests.ok((select status from public.friendships where id = '30000000-0000-0000-0000-0000000000ac') = 'pending',
  'alice cannot accept her own request to carol');

-- The hijack: bob has a pending request from dave and tries to rewrite it into
-- an accepted friendship with erin, who never agreed.
select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.throws($$update public.friendships
    set requester_id = '00000000-0000-0000-0000-00000000000e', status = 'accepted'
    where id = '30000000-0000-0000-0000-0000000000db'$$,
  'bob cannot rewrite a request he received into a friendship with someone else');
select tests.throws($$update public.friendships set addressee_id = '00000000-0000-0000-0000-00000000000e'
    where id = '30000000-0000-0000-0000-0000000000db'$$,
  'bob cannot hand a request he received to someone else');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000e') = 0,
  'bob still cannot read erin''s shelf');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000c');
update public.friendships set status = 'accepted' where id = '30000000-0000-0000-0000-0000000000ac';
select tests.ok((select status from public.friendships where id = '30000000-0000-0000-0000-0000000000ac') = 'accepted',
  'carol can accept alice''s request');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000a') = 2,
  'after accepting, carol reads alice''s shelf');
delete from public.friendships where id = '30000000-0000-0000-0000-0000000000ac';
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000a') = 0,
  'after unfriending, carol can no longer read alice''s shelf');
reset role;

-- ---------------------------------------------------------------------------
-- Friendship lookups don't leak other people's friendships
-- ---------------------------------------------------------------------------
select tests.ok(to_regprocedure('public.are_friends(uuid, uuid)') is null,
  'the old are_friends(a, b) lookup is gone');
select tests.login('00000000-0000-0000-0000-00000000000e');
select tests.ok(not public.is_friend_of('00000000-0000-0000-0000-00000000000a'),
  'is_friend_of only answers for the signed-in user');
reset role;
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok(public.is_friend_of('00000000-0000-0000-0000-00000000000b'), 'is_friend_of is true for an accepted friend');
reset role;
select tests.anon();
select tests.throws($$select public.is_friend_of('00000000-0000-0000-0000-00000000000a')$$,
  'anon cannot call is_friend_of');
reset role;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.profiles) = 5, 'signed-in users can look people up');
update public.profiles set display_name = 'Mallory' where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set display_name = 'Alice A.' where id = auth.uid();
select tests.throws($$update public.profiles set shelf_display = 'stacks' where id = auth.uid()$$,
  'shelf_display only accepts spines, covers or list');
update public.profiles set shelf_display = 'list' where id = auth.uid();
select tests.ok((select shelf_display from public.profiles where id = auth.uid()) = 'list',
  'list is a shelf style');
select tests.throws($$update public.profiles set username = 'Not Valid!' where id = auth.uid()$$,
  'usernames must be lowercase letters, numbers and underscores');
select tests.throws($$update public.profiles set username = 'bob' where id = auth.uid()$$,
  'usernames are unique');
reset role;
select tests.ok((select display_name is null from public.profiles where id = '00000000-0000-0000-0000-00000000000b'),
  'alice cannot edit bob''s profile');
select tests.ok((select shelf_display from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'list',
  'alice can change her own shelf style');

-- ---------------------------------------------------------------------------
-- Custom statuses: yours to change, friends can see them
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
insert into public.custom_statuses (id, label) values ('40000000-0000-0000-0000-0000000000a1', 'Lent out');
select tests.ok((select user_id from public.custom_statuses where id = '40000000-0000-0000-0000-0000000000a1')
  = '00000000-0000-0000-0000-00000000000a', 'a new status belongs to whoever made it');
select tests.throws($$insert into public.custom_statuses (label) values ('lent OUT')$$,
  'status names are unique per person, ignoring case');
select tests.throws($$insert into public.custom_statuses (label) values ('')$$, 'status names cannot be blank');
select tests.throws($$insert into public.custom_statuses (label) values (repeat('x', 26))$$,
  'status names are at most 25 characters');
update public.custom_statuses set label = repeat('x', 25) where id = '40000000-0000-0000-0000-0000000000a1';
select tests.ok(true, 'a 25-character status name is allowed');
select tests.throws($$update public.custom_statuses set label = repeat('y', 26) where id = '40000000-0000-0000-0000-0000000000a1'$$,
  'a status cannot be renamed past 25 characters');
update public.custom_statuses set label = 'Lent out' where id = '40000000-0000-0000-0000-0000000000a1';
select tests.throws($$insert into public.custom_statuses (label) values ('Second')$$,
  'All, 4 built-in statuses and 1 of your own fill the 6 chips');
select tests.throws($$insert into public.custom_statuses (user_id, label) values ('00000000-0000-0000-0000-00000000000b', 'Spam')$$,
  'alice cannot add a status for bob');
update public.user_books set custom_status_id = '40000000-0000-0000-0000-0000000000a1'
  where id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok((select custom_status_id from public.user_books where id = '20000000-0000-0000-0000-0000000000a1')
  = '40000000-0000-0000-0000-0000000000a1', 'alice can put her book on her own status');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000b');
insert into public.custom_statuses (id, label) values ('40000000-0000-0000-0000-0000000000b1', 'Lent out');
select tests.ok(true, 'two people can each have a status with the same name');
select tests.ok((select count(*) from public.custom_statuses where user_id = '00000000-0000-0000-0000-00000000000a') = 1,
  'bob sees his friend alice''s statuses');
select tests.throws($$update public.user_books set custom_status_id = '40000000-0000-0000-0000-0000000000a1'
  where id = '20000000-0000-0000-0000-0000000000b1'$$, 'bob cannot use alice''s status on his book');
update public.custom_statuses set label = 'Hacked' where id = '40000000-0000-0000-0000-0000000000a1';
delete from public.custom_statuses where id = '40000000-0000-0000-0000-0000000000a1';
reset role;
select tests.ok((select label from public.custom_statuses where id = '40000000-0000-0000-0000-0000000000a1') = 'Lent out',
  'bob cannot rename or delete alice''s status');

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.custom_statuses where user_id = '00000000-0000-0000-0000-00000000000a') = 0,
  'carol cannot see alice''s statuses before accepting');
reset role;

select tests.login('00000000-0000-0000-0000-00000000000a');
delete from public.custom_statuses where id = '40000000-0000-0000-0000-0000000000a1';
reset role;
select tests.ok((select custom_status_id is null from public.user_books
  where id = '20000000-0000-0000-0000-0000000000a1'), 'deleting a status puts its books back on their usual status');

-- Statuses saved under the old limit of 6 are kept, but no more can be added until under the limit.
alter table public.custom_statuses disable trigger custom_statuses_limit;
insert into public.custom_statuses (user_id, label) values
  ('00000000-0000-0000-0000-00000000000a', 'Old one'), ('00000000-0000-0000-0000-00000000000a', 'Old two');
alter table public.custom_statuses enable trigger custom_statuses_limit;
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.custom_statuses where user_id = auth.uid()) = 2, 'statuses over the limit are kept');
select tests.throws($$insert into public.custom_statuses (label) values ('Third')$$,
  'nobody over the limit can add another');
delete from public.custom_statuses where label = 'Old two';
select tests.throws($$insert into public.custom_statuses (label) values ('Third')$$,
  'deleting down to the limit still leaves no room for another');
delete from public.custom_statuses where label = 'Old one';
insert into public.custom_statuses (label) values ('Third');
select tests.ok(true, 'under the limit, a status can be added again');
delete from public.custom_statuses where label = 'Third';
reset role;

-- ---------------------------------------------------------------------------
-- Shared book catalogue
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
insert into public.books (isbn13, title, cover_url)
  values ('9780439708180', 'Harry Potter', 'https://covers.openlibrary.org/b/id/1-L.jpg');
select tests.ok(exists (select 1 from public.books where isbn13 = '9780439708180'), 'signed-in users can add an edition');
select tests.throws($$insert into public.books (title, cover_url) values ('Bad', 'javascript:alert(1)')$$,
  'cover images must be https URLs');
select tests.throws($$insert into public.books (title, cover_url) values ('Bad', 'http://example.com/a.jpg')$$,
  'plain http cover images are rejected');
select tests.throws($$insert into public.books (isbn13, title) values ('12345', 'Bad')$$,
  'malformed ISBN-13s are rejected');
select tests.ok((select added_by from public.books where isbn13 = '9780439708180') = auth.uid(),
  'a new edition records who added it');
select tests.throws($$insert into public.books (isbn13, title) values ('9780439708180', 'Again')$$,
  'one person can add an ISBN only once');
select tests.throws($$insert into public.books (title, added_by) values ('Forged', '00000000-0000-0000-0000-00000000000b')$$,
  'nobody can add an edition in someone else''s name');
select tests.throws($$insert into public.books (title, added_by) values ('Nameless', null)$$,
  'nobody can add an edition without their name on it');
select tests.throws($$insert into public.books (title, isbn10) values ('Bad', '0000000000?tag=attacker-20&x=')$$,
  'malformed ISBN-10s are rejected, so they can''t rewrite Buy links');
select tests.throws($$insert into public.books (title, cover_url) values ('Bad', 'https://tracker.example.com/pixel.gif')$$,
  'covers must come from Open Library (or Google Books, for older editions)');
select tests.throws($$insert into public.books (title, cover_url) values ('Bad', 'https://covers.openlibrary.org.evil.example/a.jpg')$$,
  'look-alike cover hosts are rejected');
select tests.throws($$insert into public.books (title) values (repeat('x', 501))$$, 'titles are capped at 500 characters');
select tests.throws($$insert into public.books (title, subtitle) values ('Bad', repeat('x', 501))$$, 'subtitles are capped');
select tests.throws($$insert into public.books (title, authors) values ('Bad', array_fill('A'::text, array[21]))$$,
  'at most 20 authors');
select tests.throws($$insert into public.books (title, authors) values ('Bad', array[repeat('x', 201)])$$,
  'author names are capped at 200 characters');
select tests.throws($$insert into public.books (title, work_key) values ('Bad', 'javascript:x')$$,
  'work keys must look like Open Library work ids');
select tests.login('00000000-0000-0000-0000-00000000000b');
insert into public.books (isbn13, isbn10, title, authors, cover_url)
  values ('9780439708180', '0439708184', 'Harry Potter and the Sorcerer''s Stone', '{J. K. Rowling}',
    'https://covers.openlibrary.org/b/id/10521270-L.jpg?default=false');
select tests.ok((select count(*) from public.books where isbn13 = '9780439708180') = 2,
  'someone else adding the same ISBN gets their own edition, not the first person''s');
update public.books set title = 'Vandalised' where id = '10000000-0000-0000-0000-000000000001';
delete from public.books where id = '10000000-0000-0000-0000-000000000001';
reset role;
select tests.ok((select title from public.books where id = '10000000-0000-0000-0000-000000000001') = 'Pride and Prejudice',
  'nobody can edit or delete a catalogue entry');

-- ---------------------------------------------------------------------------
-- Friend request limits
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
  select ('40000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'spam' || n || '@example.com',
    jsonb_build_object('username', 'spam_' || n)
  from generate_series(1, 60) n;
-- Erin sent one request earlier in this file; 18 more plus one makes 20 today.
select tests.login('00000000-0000-0000-0000-00000000000e');
insert into public.friendships (requester_id, addressee_id, created_at)
  select auth.uid(), ('40000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, now() - interval '2 days'
  from generate_series(1, 18) n;
select tests.ok((select bool_and(created_at > now() - interval '1 minute') from public.friendships where requester_id = auth.uid()),
  'friend requests can''t be back-dated');
insert into public.friendships (requester_id, addressee_id) values (auth.uid(), '40000000-0000-0000-0000-000000000020');
select tests.throws($$insert into public.friendships (requester_id, addressee_id) values (auth.uid(), '40000000-0000-0000-0000-000000000021')$$,
  'at most 20 friend requests a day');
reset role;
update public.friendships set created_at = now() - interval '2 days' where requester_id = '00000000-0000-0000-0000-00000000000e';
-- Thirty older requests still waiting, added without the limit trigger.
alter table public.friendships disable trigger friendships_request_limit;
insert into public.friendships (requester_id, addressee_id, status, created_at)
  select '00000000-0000-0000-0000-00000000000e', ('40000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pending',
    now() - interval '2 days'
  from generate_series(21, 50) n;
alter table public.friendships enable trigger friendships_request_limit;
select tests.login('00000000-0000-0000-0000-00000000000e');
select tests.throws($$insert into public.friendships (requester_id, addressee_id) values (auth.uid(), '40000000-0000-0000-0000-000000000051')$$,
  'at most 50 friend requests waiting for an answer');
reset role;

rollback;
\echo 'All RLS tests passed.'
