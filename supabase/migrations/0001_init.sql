-- Bookish Problem: initial schema
-- Run in the Supabase SQL editor (or `supabase db push`).

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- Create a profile automatically when someone signs up.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'username',
      'user_' || substr(replace(new.id::text, '-', ''), 1, 10)
    ),
    new.raw_user_meta_data ->> 'display_name'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Books: shared catalogue of editions
-- ---------------------------------------------------------------------------
create table public.books (
  id uuid primary key default gen_random_uuid(),
  isbn13 text unique,
  isbn10 text,
  title text not null,
  subtitle text,
  authors text[] not null default '{}',
  publisher text,
  published_date text,
  edition_name text,          -- e.g. "Collector's Edition", "Signed first printing"
  format text,                -- e.g. Hardcover, Paperback, Ebook
  page_count int,
  cover_url text,
  work_key text,              -- Open Library work id, groups editions of the same book
  open_library_key text,      -- Open Library edition id
  google_books_id text,
  created_at timestamptz not null default now()
);

create index books_work_key_idx on public.books (work_key);

-- ---------------------------------------------------------------------------
-- A user's copy of an edition, on their library or wishlist
-- ---------------------------------------------------------------------------
create type public.shelf as enum ('library', 'wishlist');
create type public.reading_status as enum ('want_to_read', 'reading', 'read', 'did_not_finish');

create table public.user_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  shelf public.shelf not null default 'library',
  reading_status public.reading_status not null default 'want_to_read',
  rating smallint check (rating between 1 and 5),
  started_at date,
  finished_at date,
  notes text,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, book_id)
);

create index user_books_user_idx on public.user_books (user_id, shelf);

create function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger user_books_touch
  before update on public.user_books
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Friendships
-- ---------------------------------------------------------------------------
create type public.friendship_status as enum ('pending', 'accepted');

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

-- One friendship per pair, whichever direction it was requested in.
create unique index friendships_pair_idx on public.friendships (
  least(requester_id, addressee_id),
  greatest(requester_id, addressee_id)
);

create function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a))
  );
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.user_books enable row level security;
alter table public.friendships enable row level security;

-- Profiles: any signed-in user can look people up; you edit only your own.
create policy "profiles readable by signed-in users" on public.profiles
  for select to authenticated using (true);
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Books: shared catalogue, readable and insertable by signed-in users.
create policy "books readable" on public.books
  for select to authenticated using (true);
create policy "books insertable" on public.books
  for insert to authenticated with check (true);

-- User books: you and your accepted friends can read; only you can write.
create policy "read own or friends' books" on public.user_books
  for select to authenticated
  using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));
create policy "insert own books" on public.user_books
  for insert to authenticated with check (user_id = auth.uid());
create policy "update own books" on public.user_books
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own books" on public.user_books
  for delete to authenticated using (user_id = auth.uid());

-- Friendships: both people see it; requester creates; addressee accepts; either removes.
create policy "see own friendships" on public.friendships
  for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy "send friend request" on public.friendships
  for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');
create policy "accept friend request" on public.friendships
  for update to authenticated
  using (addressee_id = auth.uid())
  with check (addressee_id = auth.uid());
create policy "remove friendship" on public.friendships
  for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));
