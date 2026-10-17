-- Book clubs: a group of friends reading one book together, with polls to pick the next one.
-- Run after 0001-0010.
--
-- Whoever creates a club owns it. They invite their accepted friends, set the book and
-- the dates it's being read between, and start polls of 2 to 5 books with a closing time.
-- Invited friends see the club and choose to join or decline; members see the book, the
-- other members and the polls, and get one vote per poll that they can change until it
-- closes. Anyone but the owner can leave; the owner deletes the club instead.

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
grant update (name, book_work_key, book_title, book_authors, book_cover_url, reading_starts, reading_ends)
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
grant update (status) on public.book_club_members to authenticated;

create policy "members and invitees see who's in the club" on public.book_club_members
  for select to authenticated using (public.can_see_club(club_id));
-- Only the owner invites, and only their accepted friends.
create policy "owner invites friends" on public.book_club_members
  for insert to authenticated
  with check (status = 'invited' and public.is_club_owner(club_id) and public.is_friend_of(user_id));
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
