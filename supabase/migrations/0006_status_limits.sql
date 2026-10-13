-- Tighter limits on statuses of your own: up to 6 per person, names up to 25 characters.
-- Run after 0001-0005.
--
-- The name check is added "not valid", so it applies to new and renamed statuses
-- without failing on any longer name saved before this migration.

alter table public.custom_statuses
  add constraint custom_statuses_label_length check (char_length(label) <= 25) not valid;

create or replace function public.custom_statuses_limit()
returns trigger language plpgsql set search_path = public as $$
begin
  -- One add at a time per person, so two quick adds can't both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('custom_statuses:' || new.user_id::text));
  if (select count(*) from public.custom_statuses where user_id = new.user_id) >= 6 then
    raise exception 'You can have up to 6 statuses of your own.';
  end if;
  return new;
end;
$$;
