-- Profile page: profile pictures, and limits on what a profile can hold.
-- Run in the Supabase SQL editor after the earlier migrations.

-- ---------------------------------------------------------------------------
-- 1. A public "avatars" bucket for profile pictures.
--    Anyone with the link can see a picture (friends see them next to names),
--    and each person can only add, replace or delete files in their own folder,
--    avatars/<their user id>/... The app shrinks pictures to 512px JPEGs first.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "read own avatar files" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "upload own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "replace own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 2. Profiles are readable by every signed-in user, so keep what's on them tidy.
--    Picture links must be https (no javascript:/data: URLs shown to friends) and
--    names stay short. NOT VALID: existing rows are left alone, new values are checked.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add constraint profiles_avatar_url_https check (avatar_url is null or avatar_url ~ '^https://') not valid,
  add constraint profiles_display_name_length check (display_name is null or char_length(display_name) <= 50) not valid;
