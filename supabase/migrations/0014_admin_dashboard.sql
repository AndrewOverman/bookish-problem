-- Admin dashboard: who the admins are, app-wide and per-user statistics, book clubs and
-- their members, profile edits by an admin, and a log of errors people hit in the app.
-- Run after 0001-0013.
--
-- Nobody is an admin until you add yourself. In the SQL editor, after running this file:
--
--   insert into public.app_admins (user_id)
--     select id from auth.users where email = 'you@example.com';
--
-- Admins read everything here through the admin_* functions below, which check
-- is_admin() first and refuse everyone else. Changing someone's sign-in (email, password,
-- suspending, deleting) needs Supabase's service key, so that lives in the admin-users
-- Edge Function (supabase/functions/admin-users), which asks is_admin() the same way.

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------
create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Nobody reads or changes the list over the API; admins manage it with admin_set_admin().
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create function public.require_admin()
returns void
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do that.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.require_admin() from public, anon, authenticated;

-- has_plus() (0012) only answers signed-in people about themselves. Admins see who has Plus
-- on the dashboard, so they get an answer about anyone; everyone else still doesn't.
create or replace function public.has_plus(uid uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select (auth.uid() is null or uid = auth.uid() or public.is_admin())
    and (
      exists (
        select 1 from public.subscriptions s
        where s.user_id = uid
          and (s.status in ('active', 'on_trial', 'past_due')
            or (s.status = 'cancelled' and s.ends_at > now()))
      )
      or exists (select 1 from public.plus_trials t where t.user_id = uid and t.ends_at > now())
    );
$$;

-- ---------------------------------------------------------------------------
-- Errors people hit in the app
-- ---------------------------------------------------------------------------
-- The app reports crashes, uncaught errors and errors it shows on screen. Anyone can add
-- one (signed out too, e.g. on the sign-in page); only admins can read or clear them.
create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  -- Always the reporter (or nobody when signed out): the app can't set it.
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  -- 'crash': a screen failed to draw. 'uncaught': nothing caught it. 'shown': the app showed it.
  kind text not null default 'shown' check (kind in ('crash', 'uncaught', 'shown')),
  message text not null check (char_length(message) between 1 and 1000),
  stack text check (char_length(stack) <= 8000),
  -- The page it happened on, e.g. "/club/1234".
  screen text check (char_length(screen) <= 200),
  platform text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 40),
  -- Anything else worth knowing, e.g. {"action": "add to library"}.
  context jsonb check (pg_column_size(context) <= 4000),
  created_at timestamptz not null default now()
);

create index app_errors_created_idx on public.app_errors (created_at desc);
create index app_errors_user_idx on public.app_errors (user_id, created_at desc);

-- One noisy device can't flood the log: past 20 reports a minute per user (or from signed-out
-- visitors as a whole), extra reports are dropped quietly rather than failing in the app.
create function public.app_errors_rate_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if (
    select count(*) from public.app_errors
    where user_id is not distinct from new.user_id and created_at > now() - interval '1 minute'
  ) >= 20 then
    return null;
  end if;
  return new;
end;
$$;

create trigger app_errors_rate_limit
  before insert on public.app_errors
  for each row execute function public.app_errors_rate_limit();

revoke execute on function public.app_errors_rate_limit() from public, anon, authenticated;

alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;
-- Who reported it and when are filled in by the database.
grant insert (kind, message, stack, screen, platform, app_version, context) on public.app_errors to anon, authenticated;
grant select, delete on public.app_errors to authenticated;

create policy "anyone reports errors as themselves" on public.app_errors
  for insert to anon, authenticated with check (user_id is not distinct from auth.uid());
create policy "admins read errors" on public.app_errors
  for select to authenticated using (public.is_admin());
create policy "admins clear errors" on public.app_errors
  for delete to authenticated using (public.is_admin());

-- The most common errors since a time, newest first among equals: what keeps going wrong.
create function public.admin_error_groups(since timestamptz)
returns table (message text, kind text, occurrences bigint, people bigint, last_seen timestamptz)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.require_admin();
  return query
    select e.message, e.kind, count(*), count(distinct e.user_id), max(e.created_at)
    from public.app_errors e
    where e.created_at >= since
    group by e.message, e.kind
    order by count(*) desc, max(e.created_at) desc
    limit 20;
end;
$$;

-- ---------------------------------------------------------------------------
-- App-wide statistics
-- ---------------------------------------------------------------------------

-- Counts per calendar month for the last 12 months (oldest first), from a list of timestamps.
create function public.monthly_counts(stamps timestamptz[])
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'count', n) order by m), '[]')
  from (
    select m, (select count(*) from unnest(stamps) s where date_trunc('month', s) = m) as n
    from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
  ) months;
$$;

revoke execute on function public.monthly_counts(timestamptz[]) from public, anon, authenticated;

create function public.admin_app_stats()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'new_users_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'new_users_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_users_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'active_users_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'suspended_users', (select count(*) from auth.users where banned_until > now()),
    'unconfirmed_users', (select count(*) from auth.users where email_confirmed_at is null),
    'plus_members', (select count(*) from public.profiles p where public.has_plus(p.id)),
    'paying_subscribers', (select count(*) from public.subscriptions where status = 'active'),
    'trials_running', (select count(*) from public.plus_trials where ends_at > now()),
    -- Each person has their own row for an ISBN (0013), so editions are counted by ISBN.
    'editions', (select count(distinct coalesce(isbn13, id::text)) from public.books),
    'library_copies', (select count(*) from public.user_books where shelf = 'library'),
    'wishlist_items', (select count(*) from public.user_books where shelf = 'wishlist'),
    'books_read', (select count(*) from public.user_books where reading_status = 'read'),
    'status_counts', (
      select coalesce(jsonb_object_agg(reading_status, n), '{}')
      from (select reading_status, count(*) n from public.user_books where shelf = 'library' group by reading_status) s
    ),
    'loans', (select count(*) from public.book_loans),
    'friendships', (select count(*) from public.friendships where status = 'accepted'),
    'friend_requests', (select count(*) from public.friendships where status = 'pending'),
    'clubs', (select count(*) from public.book_clubs),
    'club_members', (select count(*) from public.book_club_members where status = 'joined'),
    'club_invites', (select count(*) from public.book_club_members where status = 'invited'),
    'polls', (select count(*) from public.book_club_polls),
    'votes', (select count(*) from public.book_club_votes),
    'posts', (select count(*) from public.book_club_posts),
    'errors_24h', (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
    'errors_7d', (select count(*) from public.app_errors where created_at > now() - interval '7 days'),
    'signups_by_month', public.monthly_counts(array(select created_at from auth.users)),
    'books_added_by_month', public.monthly_counts(array(select added_at from public.user_books)),
    'books_finished_by_month', public.monthly_counts(
      array(select finished_at::timestamptz from public.user_books where reading_status = 'read' and finished_at is not null)
    ),
    -- Copies of the same ISBN count together, shown with the first row anyone added for it.
    'top_books', (
      select coalesce(jsonb_agg(t order by t.owners desc, t.title), '[]')
      from (
        select b.id, b.title, b.authors, b.cover_url, b.isbn13, c.n as owners
        from (
          select (array_agg(b.id order by b.created_at, b.id))[1] as book_id, count(*) as n
          from public.user_books ub join public.books b on b.id = ub.book_id
          where ub.shelf = 'library'
          group by coalesce(b.isbn13, b.id::text)
          order by count(*) desc, min(b.title)
          limit 10
        ) c
        join public.books b on b.id = c.book_id
      ) t
    ),
    'top_wished', (
      select coalesce(jsonb_agg(t order by t.wanted desc, t.title), '[]')
      from (
        select b.id, b.title, b.authors, b.cover_url, b.isbn13, c.n as wanted
        from (
          select (array_agg(b.id order by b.created_at, b.id))[1] as book_id, count(*) as n
          from public.user_books ub join public.books b on b.id = ub.book_id
          where ub.shelf = 'wishlist'
          group by coalesce(b.isbn13, b.id::text)
          order by count(*) desc, min(b.title)
          limit 10
        ) c
        join public.books b on b.id = c.book_id
      ) t
    )
  ) into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create function public.admin_list_users()
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz,
  banned_until timestamptz,
  is_admin boolean,
  has_plus boolean,
  library_count bigint,
  wishlist_count bigint,
  read_count bigint,
  reading_count bigint,
  friends_count bigint,
  clubs_count bigint,
  errors_7d bigint
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.require_admin();
  return query
    select
      u.id, p.username, p.display_name, p.avatar_url, u.email::text, u.created_at, u.last_sign_in_at,
      u.email_confirmed_at, u.banned_until,
      exists (select 1 from public.app_admins a where a.user_id = u.id),
      public.has_plus(u.id),
      (select count(*) from public.user_books ub where ub.user_id = u.id and ub.shelf = 'library'),
      (select count(*) from public.user_books ub where ub.user_id = u.id and ub.shelf = 'wishlist'),
      (select count(*) from public.user_books ub where ub.user_id = u.id and ub.reading_status = 'read'),
      (select count(*) from public.user_books ub where ub.user_id = u.id and ub.shelf = 'library' and ub.reading_status = 'reading'),
      (select count(*) from public.friendships f where f.status = 'accepted' and u.id in (f.requester_id, f.addressee_id)),
      (select count(*) from public.book_club_members m where m.user_id = u.id and m.status = 'joined'),
      (select count(*) from public.app_errors e where e.user_id = u.id and e.created_at > now() - interval '7 days')
    from auth.users u
    left join public.profiles p on p.id = u.id
    order by u.created_at desc;
end;
$$;

-- Everything about one person: their account, their numbers, clubs, friends and recent errors.
create function public.admin_user_detail(target uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'user', (select to_jsonb(u) from public.admin_list_users() u where u.id = target),
    'status_counts', (
      select coalesce(jsonb_object_agg(reading_status, n), '{}')
      from (
        select reading_status, count(*) n from public.user_books
        where user_id = target and shelf = 'library' group by reading_status
      ) s
    ),
    'pages_read', (
      select coalesce(sum(b.page_count), 0) from public.user_books ub join public.books b on b.id = ub.book_id
      where ub.user_id = target and ub.reading_status = 'read'
    ),
    'average_rating', (
      select round(avg(rating)::numeric, 1) from public.user_books where user_id = target and rating is not null
    ),
    'finished_by_year', (
      select coalesce(jsonb_agg(jsonb_build_object('year', y, 'count', n) order by y), '[]')
      from (
        select extract(year from finished_at)::int y, count(*) n from public.user_books
        where user_id = target and reading_status = 'read' and finished_at is not null
        group by 1
      ) s
    ),
    'books_added_by_month', public.monthly_counts(array(select added_at from public.user_books where user_id = target)),
    'loans', (select count(*) from public.book_loans where user_id = target),
    'custom_statuses', (select count(*) from public.custom_statuses where user_id = target),
    'posts', (select count(*) from public.book_club_posts where user_id = target),
    'pending_requests', (
      select count(*) from public.friendships where status = 'pending' and target in (requester_id, addressee_id)
    ),
    'recent_books', (
      select coalesce(jsonb_agg(r order by r.added_at desc), '[]')
      from (
        select b.title, b.authors, b.cover_url, ub.shelf, ub.reading_status, ub.added_at
        from public.user_books ub join public.books b on b.id = ub.book_id
        where ub.user_id = target
        order by ub.added_at desc
        limit 10
      ) r
    ),
    'clubs', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'status', m.status, 'owner', c.owner_id = target
      ) order by c.name), '[]')
      from public.book_club_members m join public.book_clubs c on c.id = m.club_id
      where m.user_id = target
    ),
    'friends', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url
      ) order by p.username), '[]')
      from public.friendships f
      join public.profiles p on p.id = case when f.requester_id = target then f.addressee_id else f.requester_id end
      where f.status = 'accepted' and target in (f.requester_id, f.addressee_id)
    ),
    'recent_errors', (
      select coalesce(jsonb_agg(e order by e.created_at desc), '[]')
      from (
        select id, kind, message, screen, platform, created_at from public.app_errors
        where user_id = target order by created_at desc limit 10
      ) e
    )
  ) into result;
  if result -> 'user' is null or result -> 'user' = 'null'::jsonb then
    raise exception 'No such user.' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

-- An admin fixes someone's username or name, or takes down their picture.
-- (Picture files are removed by the admin-users Edge Function, which has storage access.)
create function public.admin_update_profile(target uuid, new_username text, new_display_name text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.require_admin();
  update public.profiles
    set username = lower(btrim(new_username)), display_name = nullif(btrim(new_display_name), '')
    where id = target;
  if not found then
    raise exception 'No such user.' using errcode = 'P0002';
  end if;
end;
$$;

-- Makes someone an admin or takes it away. There's always at least one admin left.
create function public.admin_set_admin(target uuid, make_admin boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.require_admin();
  if make_admin then
    insert into public.app_admins (user_id) values (target) on conflict do nothing;
  else
    perform 1 from public.app_admins for update;
    if (select count(*) from public.app_admins where user_id <> target) = 0 then
      raise exception 'There has to be at least one admin.' using errcode = 'check_violation';
    end if;
    delete from public.app_admins where user_id = target;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Book clubs
-- ---------------------------------------------------------------------------
create function public.admin_list_clubs()
returns table (
  id uuid,
  name text,
  owner_id uuid,
  owner_username text,
  owner_display_name text,
  book_title text,
  book_authors text[],
  book_cover_url text,
  reading_starts date,
  reading_ends date,
  meeting_at timestamptz,
  created_at timestamptz,
  members bigint,
  invited bigint,
  polls bigint,
  posts bigint,
  books_read bigint
)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.require_admin();
  return query
    select
      c.id, c.name, c.owner_id, p.username, p.display_name, c.book_title, c.book_authors, c.book_cover_url,
      c.reading_starts, c.reading_ends, c.meeting_at, c.created_at,
      (select count(*) from public.book_club_members m where m.club_id = c.id and m.status = 'joined'),
      (select count(*) from public.book_club_members m where m.club_id = c.id and m.status = 'invited'),
      (select count(*) from public.book_club_polls x where x.club_id = c.id),
      (select count(*) from public.book_club_posts x where x.club_id = c.id),
      (select count(*) from public.book_club_past_books x where x.club_id = c.id)
    from public.book_clubs c
    left join public.profiles p on p.id = c.owner_id
    order by c.created_at desc;
end;
$$;

-- One club: its members with their check-in on the current book, and the books it has read.
create function public.admin_club_detail(club uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'club', (select to_jsonb(c) from public.admin_list_clubs() c where c.id = club),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
        'status', m.status, 'since', m.created_at, 'owner', m.user_id = c.owner_id,
        'progress', (
          select g.percent from public.book_club_progress g
          where g.club_id = c.id and g.book_round = c.book_round and g.user_id = m.user_id
        ),
        'posts', (select count(*) from public.book_club_posts x where x.club_id = c.id and x.user_id = m.user_id)
      ) order by m.user_id = c.owner_id desc, m.status desc, p.username), '[]')
      from public.book_clubs c
      join public.book_club_members m on m.club_id = c.id
      left join public.profiles p on p.id = m.user_id
      where c.id = club
    ),
    'past_books', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'title', b.book_title, 'authors', b.book_authors, 'reading_starts', b.reading_starts, 'reading_ends', b.reading_ends,
        'average_rating', (
          select round(avg(r.rating)::numeric, 1) from public.book_club_ratings r
          where r.club_id = b.club_id and r.book_round = b.book_round
        )
      ) order by b.reading_ends desc nulls last), '[]')
      from public.book_club_past_books b where b.club_id = club
    )
  ) into result;
  if result -> 'club' is null or result -> 'club' = 'null'::jsonb then
    raise exception 'No such club.' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

-- Only signed-in callers reach these; each one refuses anyone who isn't an admin.
revoke execute on function public.admin_error_groups(timestamptz) from public, anon;
revoke execute on function public.admin_app_stats() from public, anon;
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.admin_user_detail(uuid) from public, anon;
revoke execute on function public.admin_update_profile(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_admin(uuid, boolean) from public, anon;
revoke execute on function public.admin_list_clubs() from public, anon;
revoke execute on function public.admin_club_detail(uuid) from public, anon;
grant execute on function public.admin_error_groups(timestamptz) to authenticated;
grant execute on function public.admin_app_stats() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_user_detail(uuid) to authenticated;
grant execute on function public.admin_update_profile(uuid, text, text) to authenticated;
grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;
grant execute on function public.admin_list_clubs() to authenticated;
grant execute on function public.admin_club_detail(uuid) to authenticated;
