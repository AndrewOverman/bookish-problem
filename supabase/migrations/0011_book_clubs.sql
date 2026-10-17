-- Book clubs: a group of friends reading one book together, with polls to pick the next one.
-- Run after 0001-0010.
--
-- Whoever creates a club owns it. They invite their accepted friends, set the book and
-- the dates it's being read between, and start polls of 2 to 5 books with a closing time.
-- Invited friends see the club and choose to join or decline; members see the book, the
-- other members and the polls, and get one vote per poll that they can change until it
-- closes. Anyone but the owner can leave; the owner deletes the club instead.
--
-- Each book a club reads is a "round". Discussion posts, reading check-ins and ratings
-- belong to the round they were made in, so a new book starts with a clean slate, and
-- the books read before are kept as the club's history. The owner can also set when and
-- where the club meets. Members can have the club's book added to their own library as
-- Want to read (the app does that, since it needs an edition from Open Library).

-- ---------------------------------------------------------------------------
-- Clubs
-- ---------------------------------------------------------------------------
create table public.book_clubs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  -- The book being read: a work from search, not a particular edition, since members
  -- read whichever copy they have.
  book_work_key text,
  book_title text,
  book_authors text[] not null default '{}',
  book_cover_url text,
  reading_starts date,
  reading_ends date,
  -- Changes whenever the book does (set by a trigger, never by the app).
  book_round uuid,
  meeting_at timestamptz,
  meeting_place text check (meeting_place = btrim(meeting_place) and char_length(meeting_place) between 1 and 120),
  created_at timestamptz not null default now(),
  check ((book_title is null) = (reading_ends is null) and (reading_starts is null) = (reading_ends is null)),
  check (reading_ends >= reading_starts)
);

create index book_clubs_owner_idx on public.book_clubs (owner_id);

create type public.club_member_status as enum ('invited', 'joined');

create table public.book_club_members (
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.club_member_status not null default 'invited',
  -- Whether the club's books go on this member's own library as Want to read, and the
  -- last round the app did that for (so it happens once per book).
  auto_add boolean not null default true,
  added_round uuid,
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create index book_club_members_user_idx on public.book_club_members (user_id);

-- ---------------------------------------------------------------------------
-- Who's who in a club, for the access rules below. Security definer so the rules
-- on book_club_members can ask about book_club_members without looping.
-- ---------------------------------------------------------------------------
create function public.is_club_owner(club uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.book_clubs c where c.id = club and c.owner_id = auth.uid());
$$;

-- Joined members, including the owner.
create function public.is_club_member(club uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.book_club_members m
    where m.club_id = club and m.user_id = auth.uid() and m.status = 'joined'
  );
$$;

-- Joined or invited: enough to see the club and decide whether to join.
create function public.can_see_club(club uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.book_club_members m where m.club_id = club and m.user_id = auth.uid());
$$;

revoke execute on function public.is_club_owner(uuid) from public, anon;
revoke execute on function public.is_club_member(uuid) from public, anon;
revoke execute on function public.can_see_club(uuid) from public, anon;
grant execute on function public.is_club_owner(uuid) to authenticated;
grant execute on function public.is_club_member(uuid) to authenticated;
grant execute on function public.can_see_club(uuid) to authenticated;

-- The owner is the club's first member.
create function public.book_clubs_add_owner()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.book_club_members (club_id, user_id, status) values (new.id, new.owner_id, 'joined');
  return null;
end;
$$;

create trigger book_clubs_add_owner
  after insert on public.book_clubs
  for each row execute function public.book_clubs_add_owner();

revoke execute on function public.book_clubs_add_owner() from public, anon, authenticated;

alter table public.book_clubs enable row level security;
revoke all on public.book_clubs from anon, authenticated;
grant select, insert, delete on public.book_clubs to authenticated;
-- Ownership never changes hands.
grant update (name, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends, meeting_at, meeting_place)
  on public.book_clubs to authenticated;

create policy "members and invitees see the club" on public.book_clubs
  for select to authenticated using (owner_id = auth.uid() or public.can_see_club(id));
create policy "create own clubs" on public.book_clubs
  for insert to authenticated with check (owner_id = auth.uid());
create policy "owner edits the club" on public.book_clubs
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes the club" on public.book_clubs
  for delete to authenticated using (owner_id = auth.uid());

alter table public.book_club_members enable row level security;
revoke all on public.book_club_members from anon, authenticated;
grant select, insert, delete on public.book_club_members to authenticated;
grant update (status, auto_add, added_round) on public.book_club_members to authenticated;

create policy "members and invitees see who's in the club" on public.book_club_members
  for select to authenticated using (public.can_see_club(club_id));
-- Only the owner invites, and only their accepted friends.
create policy "owner invites friends" on public.book_club_members
  for insert to authenticated
  with check (status = 'invited' and public.is_club_owner(club_id) and public.is_friend_of(user_id));
-- Joining, and a member's own settings.
create policy "invitee joins" on public.book_club_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status = 'joined');
-- Declining, leaving, or the owner removing someone. The owner can't leave their own club.
create policy "leave or remove members" on public.book_club_members
  for delete to authenticated
  using (
    (user_id = auth.uid() or public.is_club_owner(club_id))
    and not exists (select 1 from public.book_clubs c where c.id = club_id and c.owner_id = user_id)
  );

-- ---------------------------------------------------------------------------
-- Polls
-- ---------------------------------------------------------------------------
create table public.book_club_polls (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  question text not null default 'What should we read next?'
    check (question = btrim(question) and char_length(question) between 1 and 120),
  closes_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index book_club_polls_club_idx on public.book_club_polls (club_id, created_at desc);

create table public.book_club_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.book_club_polls (id) on delete cascade,
  position smallint not null,
  work_key text,
  title text not null check (char_length(title) between 1 and 300),
  authors text[] not null default '{}',
  cover_url text,
  -- Lets a vote point at (option, poll), so a vote can only pick an option of its own poll.
  unique (id, poll_id),
  unique (poll_id, position)
);

create table public.book_club_votes (
  poll_id uuid not null references public.book_club_polls (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  option_id uuid not null,
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  foreign key (option_id, poll_id) references public.book_club_poll_options (id, poll_id) on delete cascade
);

-- A poll's club, and whether it's still taking votes.
create function public.poll_is_open(poll uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.book_club_polls p where p.id = poll and p.closes_at > now());
$$;

create function public.poll_club(poll uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select club_id from public.book_club_polls where id = poll;
$$;

revoke execute on function public.poll_is_open(uuid) from public, anon;
revoke execute on function public.poll_club(uuid) from public, anon;
grant execute on function public.poll_is_open(uuid) to authenticated;
grant execute on function public.poll_club(uuid) to authenticated;

-- At most 5 books in a poll.
create function public.book_club_poll_options_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform 1 from public.book_club_polls where id = new.poll_id for update;
  if (select count(*) from public.book_club_poll_options where poll_id = new.poll_id) >= 5 then
    raise exception 'A poll can have at most 5 books' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger book_club_poll_options_limit
  before insert on public.book_club_poll_options
  for each row execute function public.book_club_poll_options_limit();

revoke execute on function public.book_club_poll_options_limit() from public, anon, authenticated;

alter table public.book_club_polls enable row level security;
revoke all on public.book_club_polls from anon, authenticated;
grant select, insert, delete on public.book_club_polls to authenticated;
-- The owner can end a poll early.
grant update (closes_at) on public.book_club_polls to authenticated;

create policy "members see polls" on public.book_club_polls
  for select to authenticated using (public.is_club_member(club_id));
create policy "owner starts polls" on public.book_club_polls
  for insert to authenticated with check (public.is_club_owner(club_id) and closes_at > now());
create policy "owner ends polls" on public.book_club_polls
  for update to authenticated using (public.is_club_owner(club_id)) with check (public.is_club_owner(club_id));
create policy "owner deletes polls" on public.book_club_polls
  for delete to authenticated using (public.is_club_owner(club_id));

alter table public.book_club_poll_options enable row level security;
revoke all on public.book_club_poll_options from anon, authenticated;
grant select, insert on public.book_club_poll_options to authenticated;

create policy "members see poll books" on public.book_club_poll_options
  for select to authenticated using (public.is_club_member(public.poll_club(poll_id)));
create policy "owner adds poll books while open" on public.book_club_poll_options
  for insert to authenticated
  with check (public.is_club_owner(public.poll_club(poll_id)) and public.poll_is_open(poll_id));

alter table public.book_club_votes enable row level security;
revoke all on public.book_club_votes from anon, authenticated;
grant select, insert, delete on public.book_club_votes to authenticated;
grant update (option_id, voted_at) on public.book_club_votes to authenticated;

create policy "members see votes" on public.book_club_votes
  for select to authenticated using (public.is_club_member(public.poll_club(poll_id)));
create policy "members vote while open" on public.book_club_votes
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_club_member(public.poll_club(poll_id)) and public.poll_is_open(poll_id));
create policy "members change their vote while open" on public.book_club_votes
  for update to authenticated
  using (user_id = auth.uid() and public.poll_is_open(poll_id))
  with check (user_id = auth.uid() and public.is_club_member(public.poll_club(poll_id)) and public.poll_is_open(poll_id));
create policy "members take back their vote while open" on public.book_club_votes
  for delete to authenticated using (user_id = auth.uid() and public.poll_is_open(poll_id));

-- ---------------------------------------------------------------------------
-- Starting a poll and voting, each in one call
-- ---------------------------------------------------------------------------

-- Creates a poll with its 2 to 5 books, all or nothing. Runs as the caller, so the
-- rules above still decide whether they may. Each book is {work_key, title, authors, cover_url}.
create function public.create_club_poll(club uuid, question text, closes_at timestamptz, books jsonb)
returns uuid
language plpgsql
security invoker set search_path = public
as $$
declare
  poll_id uuid;
begin
  if jsonb_typeof(books) <> 'array' or jsonb_array_length(books) not between 2 and 5 then
    raise exception 'A poll needs 2 to 5 books' using errcode = 'check_violation';
  end if;
  insert into public.book_club_polls (club_id, question, closes_at)
    values (club, coalesce(nullif(btrim(question), ''), 'What should we read next?'), closes_at)
    returning id into poll_id;
  insert into public.book_club_poll_options (poll_id, position, work_key, title, authors, cover_url)
    select poll_id, (b.n - 1)::smallint, b.book ->> 'work_key', b.book ->> 'title',
      coalesce(array(select jsonb_array_elements_text(b.book -> 'authors')), '{}'), b.book ->> 'cover_url'
    from jsonb_array_elements(books) with ordinality as b (book, n);
  return poll_id;
end;
$$;

-- One vote per member per poll; voting again changes it.
create function public.cast_club_vote(poll uuid, option uuid)
returns void
language sql
security invoker set search_path = public
as $$
  insert into public.book_club_votes (poll_id, option_id) values (poll, option)
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id, voted_at = now();
$$;

revoke execute on function public.create_club_poll(uuid, text, timestamptz, jsonb) from public, anon;
revoke execute on function public.cast_club_vote(uuid, uuid) from public, anon;
grant execute on function public.create_club_poll(uuid, text, timestamptz, jsonb) to authenticated;
grant execute on function public.cast_club_vote(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Rounds: one per book the club reads
-- ---------------------------------------------------------------------------

-- Books the club read before its current one.
create table public.book_club_past_books (
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  book_round uuid not null,
  book_work_key text,
  book_title text not null,
  book_authors text[] not null default '{}',
  book_cover_url text,
  reading_starts date,
  reading_ends date,
  primary key (club_id, book_round)
);

-- A new book (not new dates for the same one) starts a new round; the old book goes
-- to the club's history.
create function public.book_clubs_next_round()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.book_round := case when new.book_title is null then null else gen_random_uuid() end;
  elsif new.book_title is distinct from old.book_title or new.book_work_key is distinct from old.book_work_key then
    if old.book_title is not null then
      insert into public.book_club_past_books
        (club_id, book_round, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends)
        values (old.id, old.book_round, old.book_work_key, old.book_title, old.book_authors, old.book_cover_url,
          old.reading_starts, least(old.reading_ends, current_date))
        on conflict do nothing;
    end if;
    new.book_round := case when new.book_title is null then null else gen_random_uuid() end;
  else
    new.book_round := old.book_round;
  end if;
  return new;
end;
$$;

create trigger book_clubs_next_round
  before insert or update on public.book_clubs
  for each row execute function public.book_clubs_next_round();

revoke execute on function public.book_clubs_next_round() from public, anon, authenticated;

-- The club's current round, and whether its reading window is over (its last day counts).
create function public.club_round(club uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select book_round from public.book_clubs where id = club;
$$;

create function public.club_reading_over(club uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.book_clubs where id = club and reading_ends <= current_date);
$$;

revoke execute on function public.club_round(uuid) from public, anon;
revoke execute on function public.club_reading_over(uuid) from public, anon;
grant execute on function public.club_round(uuid) to authenticated;
grant execute on function public.club_reading_over(uuid) to authenticated;

alter table public.book_club_past_books enable row level security;
revoke all on public.book_club_past_books from anon, authenticated;
grant select on public.book_club_past_books to authenticated;

create policy "members see past books" on public.book_club_past_books
  for select to authenticated using (public.is_club_member(club_id));

-- ---------------------------------------------------------------------------
-- Discussion about the current book
-- ---------------------------------------------------------------------------
create table public.book_club_posts (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  book_round uuid not null,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (body = btrim(body) and char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index book_club_posts_round_idx on public.book_club_posts (club_id, book_round, created_at);

alter table public.book_club_posts enable row level security;
revoke all on public.book_club_posts from anon, authenticated;
grant select, insert, delete on public.book_club_posts to authenticated;

create policy "members read the discussion" on public.book_club_posts
  for select to authenticated using (public.is_club_member(club_id));
create policy "members post about the current book" on public.book_club_posts
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_club_member(club_id) and book_round = public.club_round(club_id));
-- Your own posts, or any post in a club you own.
create policy "delete own posts, or any as owner" on public.book_club_posts
  for delete to authenticated using (user_id = auth.uid() or public.is_club_owner(club_id));

-- ---------------------------------------------------------------------------
-- Reading check-ins and ratings, one per member per round
-- ---------------------------------------------------------------------------
create table public.book_club_progress (
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  book_round uuid not null,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  percent smallint not null check (percent between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (club_id, book_round, user_id)
);

create table public.book_club_ratings (
  club_id uuid not null references public.book_clubs (id) on delete cascade,
  book_round uuid not null,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  rated_at timestamptz not null default now(),
  primary key (club_id, book_round, user_id)
);

alter table public.book_club_progress enable row level security;
revoke all on public.book_club_progress from anon, authenticated;
grant select, insert on public.book_club_progress to authenticated;
grant update (percent, updated_at) on public.book_club_progress to authenticated;

create policy "members see everyone's progress" on public.book_club_progress
  for select to authenticated using (public.is_club_member(club_id));
create policy "members check in on the current book" on public.book_club_progress
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_club_member(club_id) and book_round = public.club_round(club_id));
create policy "members update their check-in" on public.book_club_progress
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_club_member(club_id) and book_round = public.club_round(club_id));

alter table public.book_club_ratings enable row level security;
revoke all on public.book_club_ratings from anon, authenticated;
grant select, insert on public.book_club_ratings to authenticated;
grant update (rating, rated_at) on public.book_club_ratings to authenticated;

create policy "members see ratings" on public.book_club_ratings
  for select to authenticated using (public.is_club_member(club_id));
-- Ratings open once the reading window ends.
create policy "members rate the book when reading is over" on public.book_club_ratings
  for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_club_member(club_id)
    and book_round = public.club_round(club_id) and public.club_reading_over(club_id)
  );
create policy "members change their rating" on public.book_club_ratings
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid() and public.is_club_member(club_id)
    and book_round = public.club_round(club_id) and public.club_reading_over(club_id)
  );

-- Checks in or rates the current book, replacing the member's earlier one.
create function public.set_club_progress(club uuid, percent int)
returns void
language sql
security invoker set search_path = public
as $$
  insert into public.book_club_progress (club_id, book_round, percent)
    values (club, public.club_round(club), percent)
  on conflict (club_id, book_round, user_id) do update set percent = excluded.percent, updated_at = now();
$$;

create function public.rate_club_book(club uuid, rating int)
returns void
language sql
security invoker set search_path = public
as $$
  insert into public.book_club_ratings (club_id, book_round, rating)
    values (club, public.club_round(club), rating)
  on conflict (club_id, book_round, user_id) do update set rating = excluded.rating, rated_at = now();
$$;

revoke execute on function public.set_club_progress(uuid, int) from public, anon;
revoke execute on function public.rate_club_book(uuid, int) from public, anon;
grant execute on function public.set_club_progress(uuid, int) to authenticated;
grant execute on function public.rate_club_book(uuid, int) to authenticated;
