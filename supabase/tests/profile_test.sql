-- Profile page tests: who can upload, replace and delete profile pictures, and what
-- a profile can hold (usernames, names, picture links).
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

-- Avatar files as the database sees them (bypassing Row Level Security).
create function tests.avatar_files() returns text[]
language sql security definer as $$
  select coalesce(array_agg(name order by name), '{}') from storage.objects where bucket_id = 'avatars';
$$;

grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"username": "alice"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com',   '{"username": "bob"}');

-- ---------------------------------------------------------------------------
-- The avatars bucket
-- ---------------------------------------------------------------------------
select tests.ok((select public from storage.buckets where id = 'avatars'), 'the avatars bucket is public, so friends can see pictures');
select tests.ok((select file_size_limit from storage.buckets where id = 'avatars') = 2097152, 'avatars are capped at 2 MB');
select tests.ok((select allowed_mime_types from storage.buckets where id = 'avatars') = array['image/jpeg', 'image/png', 'image/webp'],
  'only images can be uploaded as avatars');

-- ---------------------------------------------------------------------------
-- Uploading, replacing and deleting pictures
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000a/avatar-1.jpg');
select tests.ok(tests.avatar_files() = array['00000000-0000-0000-0000-00000000000a/avatar-1.jpg'],
  'alice can upload a picture into her own folder');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000b/avatar-1.jpg')$$,
  'alice cannot upload into bob''s folder');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('avatars', 'avatar.jpg')$$,
  'pictures outside any user folder are rejected');
select tests.ok((select count(*) from storage.objects) = 1, 'alice can list her own picture');

select tests.login('00000000-0000-0000-0000-00000000000b');
insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000b/avatar-2.jpg');
select tests.ok((select count(*) from storage.objects) = 1, 'bob only sees his own files through the API');
update storage.objects set name = '00000000-0000-0000-0000-00000000000b/stolen.jpg'
  where name = '00000000-0000-0000-0000-00000000000a/avatar-1.jpg';
delete from storage.objects where name = '00000000-0000-0000-0000-00000000000a/avatar-1.jpg';
select tests.ok('00000000-0000-0000-0000-00000000000a/avatar-1.jpg' = any (tests.avatar_files()),
  'bob cannot replace or delete alice''s picture');
select tests.throws($$update storage.objects set name = '00000000-0000-0000-0000-00000000000a/mine-now.jpg'
  where name = '00000000-0000-0000-0000-00000000000b/avatar-2.jpg'$$,
  'bob cannot move his picture into alice''s folder');

select tests.login('00000000-0000-0000-0000-00000000000a');
delete from storage.objects where name = '00000000-0000-0000-0000-00000000000a/avatar-1.jpg';
select tests.ok(tests.avatar_files() = array['00000000-0000-0000-0000-00000000000b/avatar-2.jpg'],
  'alice can delete her own picture');

select tests.anon();
select tests.throws($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000a/anon.jpg')$$,
  'visitors who aren''t signed in cannot upload');

-- ---------------------------------------------------------------------------
-- Editing your profile
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
update public.profiles set username = 'alice_reads', display_name = 'Alice A.',
  avatar_url = 'https://example.supabase.co/storage/v1/object/public/avatars/00000000-0000-0000-0000-00000000000a/avatar-3.jpg'
  where id = auth.uid();
select tests.ok((select username = 'alice_reads' and display_name = 'Alice A.' and avatar_url like 'https://%'
  from public.profiles where id = auth.uid()), 'alice can change her username, name and picture');
select tests.throws($$update public.profiles set avatar_url = 'javascript:alert(1)' where id = auth.uid()$$,
  'picture links must be https');
select tests.throws($$update public.profiles set avatar_url = 'https://tracker.example.com/me.jpg' where id = auth.uid()$$,
  'profile pictures must be in Supabase storage, not on some other server');
select tests.throws($$update public.profiles set avatar_url =
    'https://example.supabase.co/storage/v1/object/public/avatars/00000000-0000-0000-0000-00000000000b/avatar-1.jpg'
    where id = auth.uid()$$,
  'a profile picture must be in your own folder');
select tests.throws($$update public.profiles set avatar_url = 'data:image/png;base64,AAAA' where id = auth.uid()$$,
  'data: picture links are rejected');
select tests.throws($$update public.profiles set display_name = repeat('a', 51) where id = auth.uid()$$,
  'names are at most 50 characters');
select tests.throws($$update public.profiles set username = 'bob' where id = auth.uid()$$,
  'usernames are unique');
update public.profiles set avatar_url = null, display_name = null where id = auth.uid();
select tests.ok((select avatar_url is null and display_name is null from public.profiles where id = auth.uid()),
  'alice can remove her picture and name');
update public.profiles set username = 'hijacked' where id = '00000000-0000-0000-0000-00000000000b';
reset role;
select tests.ok((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'bob',
  'alice cannot change bob''s username');

rollback;
\echo 'All profile tests passed.'
