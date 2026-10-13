-- Statuses of your own, added with the + next to the reading statuses at the top
-- of the library (for example "Lent out" or "On hold").
-- Run after 0001-0004.
--
-- The four built-in statuses stay as they are. A copy that has a custom status
-- shows that instead; picking a built-in status again clears it. Deleting a
-- custom status puts its books back on their built-in status.

create table public.custom_statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 30),
  created_at timestamptz not null default now(),
  -- Lets user_books point at (status, owner) so a copy can only use its owner's statuses.
  unique (id, user_id)
);

create unique index custom_statuses_label_idx on public.custom_statuses (user_id, lower(label));

-- Keep each collector to a sensible number of statuses.
create function public.custom_statuses_limit()
returns trigger language plpgsql set search_path = public as $$
begin
  if (select count(*) from public.custom_statuses where user_id = new.user_id) >= 20 then
    raise exception 'You can have up to 20 statuses of your own.';
  end if;
  return new;
end;
$$;

create trigger custom_statuses_limit
  before insert on public.custom_statuses
  for each row execute function public.custom_statuses_limit();

alter table public.custom_statuses enable row level security;

-- Friends see your statuses the same way they see your library.
create policy "read own or friends' statuses" on public.custom_statuses
  for select to authenticated
  using (user_id = auth.uid() or public.is_friend_of(user_id));
create policy "insert own statuses" on public.custom_statuses
  for insert to authenticated with check (user_id = auth.uid());
create policy "update own statuses" on public.custom_statuses
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own statuses" on public.custom_statuses
  for delete to authenticated using (user_id = auth.uid());

alter table public.user_books
  add column custom_status_id uuid,
  add constraint user_books_custom_status_fkey foreign key (custom_status_id, user_id)
    references public.custom_statuses (id, user_id) on delete set null (custom_status_id);

create index user_books_custom_status_idx on public.user_books (custom_status_id);
