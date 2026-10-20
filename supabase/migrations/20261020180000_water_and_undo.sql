-- Marking Plants watered, and undoing the latest Watering.
--
-- A Member records a Watering by inserting it directly (the "Members record their own
-- Waterings" policy); it's credited to them and timed now unless the app says otherwise.
-- Undo goes through undo_watering, because only a Plant's latest Watering may be removed.

alter table public.waterings alter column member_id set default auth.uid();

-- Removes a Plant's latest Watering, so its Due date goes back to what the Watering before
-- set. Any Member of the Household may undo it. The app passes the Watering it means to undo,
-- so a repeated or late undo can never remove an older Watering by mistake.
-- Errors: watering_not_found, not_latest_watering, only_watering (the Plant's Due date
-- depends on it).
create function public.undo_watering(watering_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  undone public.waterings;
  latest_id uuid;
  watering_count bigint;
begin
  select w.* into undone
  from public.waterings w
  where w.id = undo_watering.watering_id and w.household_id = (select private.my_household_id());
  if not found then
    raise exception 'watering_not_found';
  end if;

  -- One undo at a time per Plant; new Waterings of it wait too (their foreign key check
  -- needs a key-share lock on the Plant).
  perform 1 from public.plants p where p.id = undone.plant_id for update;

  select w.id into latest_id
  from public.waterings w
  where w.plant_id = undone.plant_id
  order by w.watered_at desc, w.id desc
  limit 1;
  if latest_id is distinct from undone.id then
    -- Removed meanwhile by another undo, or no longer the latest.
    if not exists (select 1 from public.waterings w where w.id = undone.id) then
      raise exception 'watering_not_found';
    end if;
    raise exception 'not_latest_watering';
  end if;

  select count(*) into watering_count from public.waterings w where w.plant_id = undone.plant_id;
  if watering_count < 2 then
    raise exception 'only_watering';
  end if;

  delete from public.waterings w where w.id = undone.id;
end
$$;
revoke execute on function public.undo_watering(uuid) from public, anon;
grant execute on function public.undo_watering(uuid) to authenticated;
