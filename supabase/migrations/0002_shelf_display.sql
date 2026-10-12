-- How a user's bookshelves look: book spines (default) or front covers.
-- Stored on the profile so the choice follows the user across devices.
alter table public.profiles
  add column shelf_display text not null default 'spines'
  check (shelf_display in ('spines', 'covers'));
