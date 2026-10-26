-- Security fixes from the pre-launch review. Run after 0001-0012.
--
-- 1. The shared book catalogue: nobody's edition overrides anybody else's any more, and
--    every new edition has to be well-formed.
-- 2. Pictures other people load (profile pictures, club and poll covers) come only from
--    places the app itself uses, so nobody can point them at a server that logs who looks.
-- 3. Friend requests are capped, so one account can't spam everybody.
--
-- New checks are NOT VALID: rows already saved are left alone, new and changed rows are
-- checked. (Nobody can change a catalogue row from the app.)

-- ---------------------------------------------------------------------------
-- 1. Each person's own editions
--    Before, isbn13 was unique and the app reused whatever row was there, so the first
--    person to add an ISBN decided its title, authors and cover for everybody. Now each
--    row records who added it, an ISBN is unique per person, and the app only reuses rows
--    that person added (or already has on a shelf). Friends still see the rows behind
--    each other's shelves, which is the friend's own data. Rows from before this have no
--    added_by and stay as they are for the people who own them.
-- ---------------------------------------------------------------------------
alter table public.books
  add column added_by uuid default auth.uid() references auth.users (id) on delete set null;

alter table public.books drop constraint books_isbn13_key;
create unique index books_added_by_isbn13_idx on public.books (added_by, isbn13);
create index books_isbn13_idx on public.books (isbn13);

drop policy "books insertable" on public.books;
create policy "books insertable" on public.books
  for insert to authenticated with check (added_by = auth.uid());

-- Up to max_items entries, none of them empty or longer than max_length.
create function public.text_list_ok(items text[], max_items int, max_length int)
returns boolean
language sql
immutable
set search_path = public
as $$
  select cardinality(items) <= max_items
    and array_position(items, null) is null
    and coalesce((select bool_and(char_length(i) between 1 and max_length) from unnest(items) i), true);
$$;

-- Covers come from Open Library's cover service, the only book source the app uses, or from
-- Google Books on clubs and editions saved before Open Library became the only source (a NOT
-- VALID check still applies when an old club row is edited, so those must keep passing).
create function public.is_cover_url(url text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select url ~ '^https://(covers\.openlibrary\.org|books\.google\.com|books\.googleusercontent\.com)/[A-Za-z0-9/._?=&%-]{1,255}$';
$$;

alter table public.books
  add constraint books_isbn10_format check (isbn10 ~ '^[0-9]{9}[0-9X]$') not valid,
  add constraint books_cover_url_host check (public.is_cover_url(cover_url)) not valid,
  add constraint books_title_length check (char_length(title) between 1 and 500) not valid,
  add constraint books_subtitle_length check (char_length(subtitle) <= 500) not valid,
  add constraint books_authors_valid check (public.text_list_ok(authors, 20, 200)) not valid,
  add constraint books_publisher_length check (char_length(publisher) <= 500) not valid,
  add constraint books_published_date_length check (char_length(published_date) <= 50) not valid,
  add constraint books_edition_name_length check (char_length(edition_name) <= 500) not valid,
  add constraint books_format_length check (char_length(format) <= 100) not valid,
  add constraint books_page_count_range check (page_count between 1 and 99999) not valid,
  add constraint books_work_key_format check (work_key ~ '^OL[0-9]+W$') not valid,
  add constraint books_open_library_key_format check (open_library_key ~ '^OL[0-9]+M$') not valid,
  add constraint books_google_books_id_format check (google_books_id ~ '^[A-Za-z0-9_-]{1,64}$') not valid;

-- ---------------------------------------------------------------------------
-- 2. Pictures other people see
--    A profile picture must be the person's own file in the avatars bucket of a Supabase
--    project (the app shows it only from this project's bucket). Club and poll covers
--    follow the catalogue's rule.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add constraint profiles_avatar_url_storage check (
    avatar_url ~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/'
      || id::text || '/[A-Za-z0-9._-]{1,100}$')
  ) not valid;

alter table public.book_clubs
  add constraint book_clubs_book_cover_url_host check (public.is_cover_url(book_cover_url)) not valid,
  add constraint book_clubs_book_title_length check (char_length(book_title) between 1 and 500) not valid,
  add constraint book_clubs_book_authors_valid check (public.text_list_ok(book_authors, 20, 200)) not valid,
  add constraint book_clubs_book_work_key_format check (book_work_key ~ '^OL[0-9]+W$') not valid;

alter table public.book_club_poll_options
  add constraint book_club_poll_options_cover_url_host check (public.is_cover_url(cover_url)) not valid,
  add constraint book_club_poll_options_authors_valid check (public.text_list_ok(authors, 20, 200)) not valid;

-- ---------------------------------------------------------------------------
-- 3. Friend requests: 20 a day, and no more than 50 waiting for an answer at once.
-- ---------------------------------------------------------------------------
create function public.friendships_request_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  -- One request at a time per person, so a burst can't all slip under the limit.
  perform pg_advisory_xact_lock(hashtext('friend_requests:' || new.requester_id::text));
  -- The app never sets this; a back-dated request would dodge the daily count.
  new.created_at := now();
  if (select count(*) from public.friendships
      where requester_id = new.requester_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of friend requests today. Try again tomorrow.'
      using errcode = 'check_violation';
  end if;
  if (select count(*) from public.friendships
      where requester_id = new.requester_id and status = 'pending') >= 50 then
    raise exception 'You have 50 friend requests waiting for an answer. Wait for some replies first.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger friendships_request_limit
  before insert on public.friendships
  for each row execute function public.friendships_request_limit();
