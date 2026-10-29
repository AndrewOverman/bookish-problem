-- Loan history: every loan that has come back. Run after 0001-0013 (it doesn't depend on 0014).
--
-- Marking a book returned still deletes the current loan (0009). A trigger copies the loan
-- here first, with today as the day it came back, so the owner can look back at who has
-- borrowed a copy. Like the current loan, the borrower's name is private to the owner.
-- Removing the book from the library removes its history too.

create table public.book_loan_history (
  id uuid primary key default gen_random_uuid(),
  user_book_id uuid not null,
  user_id uuid not null,
  borrower text not null,
  lent_on date not null,
  returned_on date not null default current_date,
  created_at timestamptz not null default now(),
  foreign key (user_book_id, user_id) references public.user_books (id, user_id) on delete cascade
);

create index book_loan_history_copy_idx on public.book_loan_history (user_book_id);
create index book_loan_history_user_idx on public.book_loan_history (user_id);

alter table public.book_loan_history enable row level security;
revoke all on public.book_loan_history from anon, authenticated;
-- Only the trigger below writes history; the owner can read it and clear entries.
grant select, delete on public.book_loan_history to authenticated;

create policy "read own loan history" on public.book_loan_history
  for select to authenticated using (user_id = auth.uid());
create policy "delete own loan history" on public.book_loan_history
  for delete to authenticated using (user_id = auth.uid());

-- A returned loan moves into the history. When the copy itself is being removed (which removes
-- its loan too) there is nothing to keep it for, so it's skipped.
create function public.book_loans_keep_history()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.user_books where id = old.user_book_id) then
    insert into public.book_loan_history (user_book_id, user_id, borrower, lent_on, returned_on)
    values (old.user_book_id, old.user_id, old.borrower, old.lent_on, greatest(current_date, old.lent_on));
  end if;
  return null;
end;
$$;

create trigger book_loans_keep_history
  after delete on public.book_loans
  for each row execute function public.book_loans_keep_history();

revoke execute on function public.book_loans_keep_history() from public, anon, authenticated;
