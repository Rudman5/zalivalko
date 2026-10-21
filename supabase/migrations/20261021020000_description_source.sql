-- Where a Plant's description comes from, so its source is credited wherever it is shown.
--
-- When a Member keeps a Care suggestion's description, the Plant records the Wikipedia page it
-- came from (its CC BY-SA licence asks for the credit). Once the description is edited away
-- from that text, the source no longer applies and is cleared.

alter table public.plants
  add column description_source_url text
    constraint plant_description_invalid_source check (
      char_length(description_source_url) <= 500 and description_source_url ~ '^https://'
    ),
  -- No description, nothing to credit.
  add constraint plant_description_invalid_source_without_description check (
    description_source_url is null or description <> ''
  );

-- Changing a Plant's description without saying where the new one comes from clears the source.
create function private.clear_stale_description_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.description is distinct from old.description
    and new.description_source_url is not distinct from old.description_source_url then
    new.description_source_url := null;
  end if;
  return new;
end
$$;

create trigger plants_clear_stale_description_source
  before update of description on public.plants
  for each row execute function private.clear_stale_description_source();

-- create_plant gains the description's source. Dropped and re-created because its parameters change.
drop function public.create_plant(uuid, text, text, int, int, timestamptz, text, text);

-- Adds a Plant to one of the Household's Rooms and records its first Watering at
-- last_watered_at, credited to the Member adding it. Returns the new Plant's id.
-- Blank Species names count as none. description_source_url is the page a Care suggestion's
-- description came from, when that is the description. A last_watered_at ahead of the server's
-- clock (a phone clock that's fast) is recorded as now.
-- Errors: last_watered_in_future (over a day ahead), plus the table's constraints
-- (plant_name_invalid, plant_description_invalid*, watering_interval_invalid_*, species_invalid_*,
-- plants_room_fkey).
create function public.create_plant(
  room_id uuid,
  name text,
  description text,
  summer_interval_days int,
  winter_interval_days int,
  last_watered_at timestamptz,
  species_scientific_name text default null,
  species_common_name text default null,
  description_source_url text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  plant_id uuid;
begin
  if last_watered_at > now() + interval '1 day' then
    raise exception 'last_watered_in_future';
  end if;

  insert into public.plants (
    room_id, name, description, summer_interval_days, winter_interval_days,
    species_scientific_name, species_common_name, description_source_url
  )
  values (
    create_plant.room_id,
    btrim(create_plant.name),
    btrim(coalesce(create_plant.description, '')),
    create_plant.summer_interval_days,
    create_plant.winter_interval_days,
    nullif(btrim(create_plant.species_scientific_name), ''),
    nullif(btrim(create_plant.species_common_name), ''),
    create_plant.description_source_url
  )
  returning id into plant_id;

  insert into public.waterings (plant_id, member_id, watered_at)
  values (plant_id, (select auth.uid()), least(last_watered_at, now()));

  return plant_id;
end
$$;
revoke execute on function public.create_plant(uuid, text, text, int, int, timestamptz, text, text, text)
  from public, anon;
grant execute on function public.create_plant(uuid, text, text, int, int, timestamptz, text, text, text)
  to authenticated;
