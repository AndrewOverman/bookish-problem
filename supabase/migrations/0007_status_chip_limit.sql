-- The status bar shows at most 6 chips: All, the built-in statuses and your own.
-- With 4 built-in statuses that leaves room for 1 of your own. Run after 0001-0006.
--
-- The room is worked out from the reading_status type, so adding a built-in status
-- shrinks it without another change here. Nothing is deleted: anyone who already has
-- more keeps them, but can't add another until they're under the limit.

create or replace function public.custom_statuses_limit()
returns trigger language plpgsql set search_path = public as $$
declare
  room int := greatest(0, 6 - 1 - cardinality(enum_range(null::public.reading_status)));
begin
  -- One add at a time per person, so two quick adds can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('custom_statuses:' || new.user_id::text));
  if (select count(*) from public.custom_statuses where user_id = new.user_id) >= room then
    raise exception 'Your library can show up to 6 statuses, including All and the built-in ones.';
  end if;
  return new;
end;
$$;
