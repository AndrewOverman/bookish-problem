-- A third library style, a list, and tags on each copy.
-- Run in the Supabase SQL editor after 0001, 0002 and 0003.

-- ---------------------------------------------------------------------------
-- 1. Shelf style: spines (default), covers, or a list.
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint profiles_shelf_display_check;
alter table public.profiles
  add constraint profiles_shelf_display_check check (shelf_display in ('spines', 'covers', 'list'));

-- ---------------------------------------------------------------------------
-- 2. Tags: a short list of the collector's own labels on their copy ("signed",
--    "favorite", "book club"). Rows are already guarded by the user_books
--    policies: only the owner can change them, friends can read them.
--    Up to 10 tags, each 1 to 30 characters, no surrounding spaces.
-- ---------------------------------------------------------------------------
create function public.tags_are_valid(tags text[])
returns boolean
language sql
immutable
set search_path = public
as $$
  select cardinality(tags) <= 10
    and array_position(tags, null) is null
    and coalesce((select bool_and(char_length(t) between 1 and 30 and t = btrim(t)) from unnest(tags) t), true);
$$;

alter table public.user_books
  add column tags text[] not null default '{}'
  constraint user_books_tags_valid check (public.tags_are_valid(tags));
