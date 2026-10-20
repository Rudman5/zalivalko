-- Handing the creator role over when the creator leaves.
--
-- Only a Household's creator can remove Members, so a creator who leaves a Household that still
-- has Members passes the role to the Member who joined longest ago (ties: the lower user id).
-- That way someone can always remove Members. Leaving otherwise works as before: see
-- 20261020130100_leave_and_remove_members.sql.

-- Errors: not_in_household, household_would_be_deleted
-- Returns the id of the Household it deleted, or null if other Members remain.
create or replace function public.leave_household(member_id uuid, delete_household boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  household uuid;
  remaining int;
begin
  select m.household_id into household from public.members m where m.user_id = member_id;
  if household is null then
    raise exception 'not_in_household';
  end if;

  -- Lock the Household so nobody joins or leaves while we decide whether this is the last Member.
  perform 1 from public.households h where h.id = household for update;
  select count(*) into remaining from public.members m
  where m.household_id = household and m.user_id <> member_id;

  if remaining = 0 then
    if not delete_household then
      raise exception 'household_would_be_deleted';
    end if;
    delete from public.households h where h.id = household; -- cascades to everything it owns
    return household;
  end if;

  delete from public.members m where m.user_id = member_id;
  update public.households h
  set created_by = (
    select m.user_id from public.members m
    where m.household_id = household
    order by m.joined_at, m.user_id
    limit 1
  )
  where h.id = household and h.created_by = member_id;
  return null;
end
$$;
revoke execute on function public.leave_household(uuid, boolean) from public, anon, authenticated;
grant execute on function public.leave_household(uuid, boolean) to service_role;

-- Households whose creator left before this migration have nobody who can remove Members.
-- Give them the same hand-over.
update public.households h
set created_by = (
  select m.user_id from public.members m
  where m.household_id = h.id
  order by m.joined_at, m.user_id
  limit 1
)
where h.created_by is null
   or not exists (select 1 from public.members m where m.user_id = h.created_by and m.household_id = h.id);
