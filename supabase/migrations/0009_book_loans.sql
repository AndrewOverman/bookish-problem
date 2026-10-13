-- Book loans: who you lent a copy to, and when. Run after 0001-0008.
--
-- One current loan per copy. The borrower's name is private to the owner, so it
-- lives in its own table that only the owner can read. Friends only see that a
-- book is out, through user_books.on_loan, which the database keeps in step with
-- the loans table (nobody sets it by hand). Marking a book returned deletes the loan.
-- Loans are separate from custom statuses: a "Lent out" status keeps working as before.

-- Lets a loan point at (copy, owner), so a loan can only be on its owner's own copy.
alter table public.user_books
  add constraint user_books_id_owner_key unique (id, user_id),
  add column on_loan boolean not null default false;

create table public.book_loans (
  user_book_id uuid primary key,
  user_id uuid not null default auth.uid(),
  borrower text not null check (borrower = btrim(borrower) and char_length(borrower) between 1 and 60),
  lent_on date not null default current_date,
  created_at timestamptz not null default now(),
  foreign key (user_book_id, user_id) references public.user_books (id, user_id) on delete cascade
);

create index book_loans_user_idx on public.book_loans (user_id);

alter table public.book_loans enable row level security;
revoke all on public.book_loans from anon, authenticated;
grant select, insert, delete on public.book_loans to authenticated;
-- Editing a loan changes who has it or since when, never which book it is.
grant update (borrower, lent_on) on public.book_loans to authenticated;

create policy "read own loans" on public.book_loans
  for select to authenticated using (user_id = auth.uid());
create policy "insert own loans" on public.book_loans
  for insert to authenticated with check (user_id = auth.uid());
create policy "update own loans" on public.book_loans
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own loans" on public.book_loans
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Keeping user_books.on_loan true exactly while a loan exists
-- ---------------------------------------------------------------------------

-- Every write to a copy recomputes on_loan from the loans table, so a value sent by
-- the app is ignored.
create function public.user_books_sync_on_loan()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  new.on_loan := exists (select 1 from public.book_loans l where l.user_book_id = new.id);
  return new;
end;
$$;

create trigger user_books_sync_on_loan
  before insert or update on public.user_books
  for each row execute function public.user_books_sync_on_loan();

-- Lending or returning touches the copy, which recomputes on_loan above.
create function public.book_loans_touch_copy()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  copy_id uuid := coalesce(new.user_book_id, old.user_book_id);
begin
  update public.user_books set on_loan = not on_loan where id = copy_id;
  return null;
end;
$$;

create trigger book_loans_touch_copy
  after insert or delete on public.book_loans
  for each row execute function public.book_loans_touch_copy();

revoke execute on function public.user_books_sync_on_loan() from public, anon, authenticated;
revoke execute on function public.book_loans_touch_copy() from public, anon, authenticated;
