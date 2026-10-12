-- Security hardening found by the post-merge security scan.
-- Run in the Supabase SQL editor after 0001 and 0002.

-- ---------------------------------------------------------------------------
-- 1. Accepting a friend request may only change its status.
--    The "accept friend request" policy checks addressee_id but not requester_id,
--    so the addressee could rewrite requester_id to any user and mark the row
--    accepted, making themselves "friends" with someone who never agreed and
--    gaining read access to that person's library and wishlist.
-- ---------------------------------------------------------------------------
revoke update on public.friendships from anon, authenticated;
grant update (status) on public.friendships to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Don't let anyone ask whether two other people are friends.
--    are_friends(a, b) is SECURITY DEFINER and callable over the API with any
--    two ids, which revealed friendships the caller isn't part of. The policy
--    only ever needs "is this user my friend?", so use auth.uid() inside.
-- ---------------------------------------------------------------------------
create function public.is_friend_of(other uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = auth.uid() and f.addressee_id = other)
        or (f.requester_id = other and f.addressee_id = auth.uid()))
  );
$$;

revoke execute on function public.is_friend_of(uuid) from public, anon;
grant execute on function public.is_friend_of(uuid) to authenticated;

drop policy "read own or friends' books" on public.user_books;
create policy "read own or friends' books" on public.user_books
  for select to authenticated
  using (user_id = auth.uid() or public.is_friend_of(user_id));

drop function public.are_friends(uuid, uuid);

-- ---------------------------------------------------------------------------
-- 3. Keep the shared book catalogue to well-formed values.
--    Any signed-in user can add editions, and everyone sees them. Cover images
--    must be https (no mixed content or javascript:/data: URLs) and ISBN-13s
--    must look like ISBN-13s. NOT VALID: existing rows are left alone, new
--    rows are checked.
-- ---------------------------------------------------------------------------
alter table public.books
  add constraint books_cover_url_https check (cover_url is null or cover_url ~ '^https://') not valid,
  add constraint books_isbn13_format check (isbn13 is null or isbn13 ~ '^97[89][0-9]{10}$') not valid;
