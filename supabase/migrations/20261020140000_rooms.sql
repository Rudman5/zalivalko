-- Rooms: named places in the Household's home that group Plants.
--
-- Any Member can create, rename and delete their Household's Rooms, directly through the
-- API; row-level security keeps each Household to its own Rooms.

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  -- Filled in from the signed-in Member, so the app never sends it.
  household_id uuid not null default private.my_household_id()
    references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  created_at timestamptz not null default now()
);
create index rooms_household_id_idx on public.rooms (household_id);

alter table public.rooms enable row level security;
revoke all on public.rooms from anon;

create policy "Members read their Household's Rooms" on public.rooms
  for select to authenticated using (household_id = (select private.my_household_id()));

create policy "Members add Rooms to their Household" on public.rooms
  for insert to authenticated with check (household_id = (select private.my_household_id()));

create policy "Members rename their Household's Rooms" on public.rooms
  for update to authenticated
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

create policy "Members delete their Household's Rooms" on public.rooms
  for delete to authenticated using (household_id = (select private.my_household_id()));

-- A Room that still has Plants can't be deleted, so no Plant or its history is lost by
-- accident. The database enforces it: plants.room_id (ticket 05) references rooms with the
-- default ON DELETE NO ACTION, so any delete of a Room with Plants fails. NO ACTION rather
-- than RESTRICT, so deleting a whole Household still cascades through its Rooms and Plants.
--
-- The app deletes through this function, which turns that refusal into a message the app
-- can show: 'room_has_plants', with the number of Plants in the error's detail.
-- Errors: room_not_found, room_has_plants.
create function public.delete_room(room_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  plant_count bigint;
begin
  delete from public.rooms r where r.id = delete_room.room_id;
  if not found then
    raise exception 'room_not_found';
  end if;
exception when foreign_key_violation then
  -- Runs only once public.plants exists, so it can name the table before then.
  select count(*) into plant_count from public.plants p where p.room_id = delete_room.room_id;
  raise exception 'room_has_plants' using detail = plant_count::text;
end
$$;
revoke execute on function public.delete_room(uuid) from public, anon;
grant execute on function public.delete_room(uuid) to authenticated;
