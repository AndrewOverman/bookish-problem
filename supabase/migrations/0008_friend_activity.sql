-- Friend activity: when someone starts or finishes a book, their friends see a short
-- banner about it the next time they open the app.
--
-- Events are written by a trigger the moment a reading status changes, never by the
-- app, so nobody can post news in someone else's name. Only accepted friends can read
-- them. Each person's "last seen" time and sharing switch live in their own private
-- row, since profiles are readable by every signed-in user.

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create type public.activity_kind as enum ('started', 'finished');

create table public.friend_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_book_id uuid not null references public.user_books (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  kind public.activity_kind not null,
  happened_at timestamptz not null default now(),
  -- One event per book and kind: marking a book Reading twice doesn't repeat the news.
  unique (user_book_id, kind)
);

create index friend_activity_user_idx on public.friend_activity (user_id, happened_at desc);

alter table public.friend_activity enable row level security;
revoke all on public.friend_activity from anon, authenticated;
grant select on public.friend_activity to authenticated;

create policy "friends read activity" on public.friend_activity
  for select to authenticated
  using (public.is_friend_of(user_id));

-- ---------------------------------------------------------------------------
-- Private settings: when you last saw friend news, and whether you share yours
-- ---------------------------------------------------------------------------
create table public.activity_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  seen_at timestamptz,
  share boolean not null default true
);

alter table public.activity_settings enable row level security;
revoke all on public.activity_settings from anon, authenticated;
grant select, insert, update on public.activity_settings to authenticated;

create policy "read own activity settings" on public.activity_settings
  for select to authenticated using (user_id = auth.uid());
create policy "insert own activity settings" on public.activity_settings
  for insert to authenticated with check (user_id = auth.uid());
create policy "update own activity settings" on public.activity_settings
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Recording events
-- ---------------------------------------------------------------------------

-- Which reading status counts as finishing a book. One place to change if a separate
-- Finished status is ever added.
create function public.is_finished_status(status public.reading_status)
returns boolean
language sql
immutable
as $$
  select status = 'read';
$$;

create function public.record_friend_activity()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  event public.activity_kind;
begin
  if new.reading_status is not distinct from old.reading_status then
    return new;
  end if;

  -- Taking a status back undoes the news, so friends who haven't looked yet never see it.
  if not public.is_finished_status(new.reading_status) then
    delete from public.friend_activity where user_book_id = new.id and kind = 'finished';
  end if;
  if new.reading_status = 'want_to_read' then
    delete from public.friend_activity where user_book_id = new.id and kind = 'started';
  end if;

  -- Old news nobody will be shown any more.
  delete from public.friend_activity
  where user_id = new.user_id and happened_at < now() - interval '30 days';

  if not coalesce((select s.share from public.activity_settings s where s.user_id = new.user_id), true) then
    return new;
  end if;

  if new.reading_status = 'reading' then
    event := 'started';
  elsif public.is_finished_status(new.reading_status) then
    event := 'finished';
  else
    return new;
  end if;

  insert into public.friend_activity (user_id, user_book_id, book_id, kind)
  values (new.user_id, new.id, new.book_id, event)
  on conflict (user_book_id, kind) do nothing;
  return new;
end;
$$;

create trigger user_books_friend_activity
  after update of reading_status on public.user_books
  for each row execute function public.record_friend_activity();

-- Switching sharing off also takes back what friends haven't seen yet.
create function public.clear_unshared_activity()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not new.share then
    delete from public.friend_activity where user_id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger activity_settings_unshare
  after insert or update of share on public.activity_settings
  for each row execute function public.clear_unshared_activity();

revoke execute on function public.record_friend_activity() from public, anon, authenticated;
revoke execute on function public.clear_unshared_activity() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reading the news
-- ---------------------------------------------------------------------------

-- Friends' events since you last looked (at most 14 days back, newest first), and marks
-- them seen so they show once, on one device. The first call only starts the clock.
-- Runs as the caller, so the friends-only policy above decides what comes back.
create function public.take_friend_activity()
returns table (
  id uuid,
  kind public.activity_kind,
  happened_at timestamptz,
  user_book_id uuid,
  friend_id uuid,
  friend_username text,
  friend_display_name text,
  friend_avatar_url text,
  book_title text,
  book_cover_url text
)
language plpgsql
security invoker set search_path = public
as $$
declare
  me uuid := auth.uid();
  since timestamptz;
begin
  if me is null then
    return;
  end if;

  insert into public.activity_settings (user_id) values (me) on conflict (user_id) do nothing;
  select s.seen_at into since from public.activity_settings s where s.user_id = me for update;
  update public.activity_settings s set seen_at = now() where s.user_id = me;

  if since is null then
    return;
  end if;

  return query
    select a.id, a.kind, a.happened_at, a.user_book_id,
           p.id, p.username, p.display_name, p.avatar_url,
           b.title, b.cover_url
    from public.friend_activity a
    join public.profiles p on p.id = a.user_id
    join public.books b on b.id = a.book_id
    where a.happened_at > greatest(since, now() - interval '14 days')
    order by a.happened_at desc
    limit 20;
end;
$$;

revoke execute on function public.take_friend_activity() from public, anon;
grant execute on function public.take_friend_activity() to authenticated;
