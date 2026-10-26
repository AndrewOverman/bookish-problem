-- Book loans tests: only the owner can see or change who has a book; friends only
-- see that it is out.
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

-- Whether a copy shows as on loan, as the database sees it (bypassing Row Level Security).
create function tests.on_loan(copy uuid) returns boolean
language sql security definer as $$
  select on_loan from public.user_books where id = copy;
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
--   alice <-> bob    accepted friends
--   alice  -> carol  pending
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.com', '{"username": "carol"}');

insert into public.books (id, isbn13, title, authors) values
  ('10000000-0000-0000-0000-000000000001', '9780141439518', 'Pride and Prejudice', '{Jane Austen}'),
  ('10000000-0000-0000-0000-000000000002', '9780451524935', '1984', '{George Orwell}');

insert into public.user_books (id, user_id, book_id, reading_status) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', 'read'),
  ('20000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'reading'),
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', 'want_to_read');

insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'pending');

-- ---------------------------------------------------------------------------
-- Lending and returning
-- ---------------------------------------------------------------------------
select tests.ok(tests.on_loan('20000000-0000-0000-0000-0000000000a1') = false, 'books start out not on loan');

select tests.login('00000000-0000-0000-0000-00000000000a');
insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a1', 'Sam');
select tests.ok((select lent_on from public.book_loans where user_book_id = '20000000-0000-0000-0000-0000000000a1') = current_date,
  'the lent date defaults to today');
select tests.ok(tests.on_loan('20000000-0000-0000-0000-0000000000a1'), 'lending a book marks it on loan');

update public.book_loans set borrower = 'Sam Lee', lent_on = '2026-01-02' where user_book_id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok((select borrower from public.book_loans where user_book_id = '20000000-0000-0000-0000-0000000000a1') = 'Sam Lee',
  'alice can change who has it and since when');
select tests.ok(tests.on_loan('20000000-0000-0000-0000-0000000000a1'), 'editing the loan keeps it on loan');

select tests.throws($$insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a1', 'Jo')$$,
  'a book can only be on one loan at a time');
select tests.throws($$update public.book_loans set user_book_id = '20000000-0000-0000-0000-0000000000a2'$$,
  'a loan cannot be moved to another book');
select tests.throws($$insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a2', '  ')$$,
  'the borrower needs a name');
select tests.throws($$insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a2', repeat('x', 61))$$,
  'borrower names are at most 60 characters');

update public.user_books set on_loan = false, rating = 5 where id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok(tests.on_loan('20000000-0000-0000-0000-0000000000a1'), 'on_loan cannot be cleared by hand');
update public.user_books set on_loan = true where id = '20000000-0000-0000-0000-0000000000a2';
select tests.ok(not tests.on_loan('20000000-0000-0000-0000-0000000000a2'), 'on_loan cannot be set by hand');

-- ---------------------------------------------------------------------------
-- Who can see and change loans
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok((select on_loan from public.user_books where id = '20000000-0000-0000-0000-0000000000a1'),
  'a friend sees that the book is on loan');
select tests.ok((select count(*) from public.book_loans) = 0, 'a friend cannot see who has it');
update public.book_loans set borrower = 'Bob';
delete from public.book_loans;
select tests.ok(tests.on_loan('20000000-0000-0000-0000-0000000000a1'), 'a friend cannot change or return the loan');
select tests.throws($$insert into public.book_loans (user_book_id, user_id, borrower) values
  ('20000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Bob')$$,
  'a friend cannot lend out someone else''s book');
select tests.throws($$insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a2', 'Bob')$$,
  'nobody can put a loan on a copy that isn''t theirs');

select tests.login('00000000-0000-0000-0000-00000000000c');
select tests.ok((select count(*) from public.user_books where user_id = '00000000-0000-0000-0000-00000000000a') = 0,
  'a pending friend sees none of alice''s books');
select tests.ok((select count(*) from public.book_loans) = 0, 'a pending friend sees no loans');

select tests.anon();
select tests.throws($$select * from public.book_loans$$, 'signed-out visitors cannot read loans');

-- ---------------------------------------------------------------------------
-- Returning
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
delete from public.book_loans where user_book_id = '20000000-0000-0000-0000-0000000000a1';
select tests.ok(not tests.on_loan('20000000-0000-0000-0000-0000000000a1'), 'marking it returned clears on loan');
select tests.ok((select count(*) from public.book_loan_history
  where user_book_id = '20000000-0000-0000-0000-0000000000a1' and borrower = 'Sam Lee'
    and lent_on = '2026-01-02' and returned_on = current_date) = 1,
  'a returned loan is kept in the history, with today as the day it came back');
select tests.throws($$insert into public.book_loan_history (user_book_id, user_id, borrower, lent_on)
  values ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Made up', '2026-01-01')$$,
  'nobody writes history by hand');
select tests.throws($$update public.book_loan_history set borrower = 'Someone else'$$,
  'history cannot be edited');

select tests.login('00000000-0000-0000-0000-00000000000b');
select tests.ok((select count(*) from public.book_loan_history) = 0, 'a friend cannot see who borrowed alice''s books');
delete from public.book_loan_history;
select tests.anon();
select tests.throws($$select * from public.book_loan_history$$, 'signed-out visitors cannot read loan history');

select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.ok((select count(*) from public.book_loan_history) = 1, 'a friend cannot clear alice''s history');

insert into public.book_loans (user_book_id, borrower) values ('20000000-0000-0000-0000-0000000000a2', 'Jo');
delete from public.user_books where id = '20000000-0000-0000-0000-0000000000a2';
reset role;
select tests.ok(not exists (select 1 from public.book_loans where user_book_id = '20000000-0000-0000-0000-0000000000a2'),
  'removing a book removes its loan');
select tests.ok(not exists (select 1 from public.book_loan_history where user_book_id = '20000000-0000-0000-0000-0000000000a2'),
  'a loan ended by removing the book is not kept');
select tests.login('00000000-0000-0000-0000-00000000000a');
delete from public.book_loan_history;
select tests.ok((select count(*) from public.book_loan_history) = 0, 'alice can clear her own history');
delete from public.user_books where id = '20000000-0000-0000-0000-0000000000a1';
reset role;

rollback;
\echo 'All book loan tests passed.'
