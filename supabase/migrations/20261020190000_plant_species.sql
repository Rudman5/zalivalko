-- A Plant's optional Species: a scientific name plus, if known, an English common name.
--
-- The names are copied onto the Plant rather than referencing the species list, so refreshing
-- that list never changes or breaks a Plant, and Identification can set a Species the list
-- doesn't have.

alter table public.plants
  add column species_scientific_name text
    constraint species_invalid_scientific_name check (
      char_length(species_scientific_name) between 1 and 200
      and species_scientific_name = btrim(species_scientific_name)
    ),
  add column species_common_name text
    constraint species_invalid_common_name check (
      char_length(species_common_name) between 1 and 200
      and species_common_name = btrim(species_common_name)
    ),
  -- A common name alone isn't a Species.
  add constraint species_invalid_without_scientific_name check (
    species_common_name is null or species_scientific_name is not null
  );

-- create_plant gains the Species. Dropped and re-created because its parameters change.
drop function public.create_plant(uuid, text, text, int, int, timestamptz);

-- Adds a Plant to one of the Household's Rooms and records its first Watering at
-- last_watered_at, credited to the Member adding it. Returns the new Plant's id.
-- Blank Species names count as none.
-- Errors: last_watered_in_future, plus the table's constraints (plant_name_invalid,
-- plant_description_invalid, watering_interval_invalid_*, species_invalid_*, plants_room_fkey).
create function public.create_plant(
  room_id uuid,
  name text,
  description text,
  summer_interval_days int,
  winter_interval_days int,
  last_watered_at timestamptz,
  species_scientific_name text default null,
  species_common_name text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  plant_id uuid;
begin
  if last_watered_at > now() + interval '5 minutes' then
    raise exception 'last_watered_in_future';
  end if;

  insert into public.plants (
    room_id, name, description, summer_interval_days, winter_interval_days,
    species_scientific_name, species_common_name
  )
  values (
    create_plant.room_id,
    btrim(create_plant.name),
    btrim(coalesce(create_plant.description, '')),
    create_plant.summer_interval_days,
    create_plant.winter_interval_days,
    nullif(btrim(create_plant.species_scientific_name), ''),
    nullif(btrim(create_plant.species_common_name), '')
  )
  returning id into plant_id;

  insert into public.waterings (plant_id, member_id, watered_at)
  values (plant_id, (select auth.uid()), last_watered_at);

  return plant_id;
end
$$;
revoke execute on function public.create_plant(uuid, text, text, int, int, timestamptz, text, text)
  from public, anon;
grant execute on function public.create_plant(uuid, text, text, int, int, timestamptz, text, text)
  to authenticated;
