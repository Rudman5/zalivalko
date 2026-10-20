-- Waterings sent from the device's offline queue.
--
-- The app gives each Watering its id when the Member taps Watered, and keeps it on the device
-- until the server has it. If the answer is lost, the app sends it again: record_watering
-- records each id once and returns the Watering either way.

-- Records that the signed-in Member watered a Plant at watered_at (when they tapped, possibly
-- while offline), as Watering watering_id. Sending the same id again changes nothing and
-- returns the Watering already recorded. A time ahead of the server's clock (a phone clock
-- that's fast) is recorded as now.
-- Errors: the table's constraints (waterings_plant_fkey when the Plant no longer exists).
create function public.record_watering(watering_id uuid, plant_id uuid, watered_at timestamptz)
returns public.waterings
language plpgsql security invoker set search_path = '' as $$
declare
  recorded public.waterings;
begin
  insert into public.waterings (id, plant_id, member_id, watered_at)
  values (
    record_watering.watering_id,
    record_watering.plant_id,
    (select auth.uid()),
    least(record_watering.watered_at, now())
  )
  on conflict (id) do nothing;

  select w.* into recorded from public.waterings w where w.id = record_watering.watering_id;
  if not found then
    -- The id is taken by another Household's Watering.
    raise exception 'watering_not_found';
  end if;
  return recorded;
end
$$;
revoke execute on function public.record_watering(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.record_watering(uuid, uuid, timestamptz) to authenticated;
