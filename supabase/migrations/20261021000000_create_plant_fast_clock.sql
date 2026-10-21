-- A phone whose clock runs a little fast can add a Plant last watered "today".
--
-- create_plant used to refuse a first Watering more than 5 minutes past the server's clock.
-- Like record_watering, it now records a time ahead of the server's clock as now, and refuses
-- only one so far ahead (over a day) that it can't be a clock running fast.

-- As before, except for when last_watered_at is ahead of now().
-- Errors: last_watered_in_future (over a day ahead), plus the table's constraints
-- (plant_name_invalid, plant_description_invalid, watering_interval_invalid_*, species_invalid_*,
-- plants_room_fkey).
create or replace function public.create_plant(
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
  if last_watered_at > now() + interval '1 day' then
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
  values (plant_id, (select auth.uid()), least(last_watered_at, now()));

  return plant_id;
end
$$;
