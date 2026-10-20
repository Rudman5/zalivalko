-- Leaving a Household and removing Members.
--
-- Any Member can leave. Only the Household's creator can remove another Member. When the last
-- Member leaves, the Household is deleted with everything it owns, including its photos.
--
-- Photos live in Storage, which SQL cannot delete from, so leaving goes through the
-- leave-household Edge Function: it calls leave_household below with the secret key and then
-- removes the deleted Household's photos through the Storage API. That is why leave_household
-- is not callable by Members directly.

-- Plant photos, stored under <household_id>/... Ticket 06 adds the Members' access policies;
-- until then only the secret key can reach it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plant-photos', 'plant-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']);

-- Errors: not_in_household, household_would_be_deleted
-- Returns the id of the Household it deleted, or null if other Members remain.
create function public.leave_household(member_id uuid, delete_household boolean default false)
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
  -- A creator who leaves gives up removing others; nobody else gains it.
  update public.households h set created_by = null where h.id = household and h.created_by = member_id;
  return null;
end
$$;
revoke execute on function public.leave_household(uuid, boolean) from public, anon, authenticated;
grant execute on function public.leave_household(uuid, boolean) to service_role;

-- Errors: not_signed_in, not_household_creator, cannot_remove_yourself, not_a_member
create function public.remove_member(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  household uuid;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  select h.id into household from public.households h
  join public.members m on m.household_id = h.id
  where m.user_id = me and h.created_by = me;
  if household is null then
    raise exception 'not_household_creator';
  end if;
  if member_id = me then
    raise exception 'cannot_remove_yourself';
  end if;

  delete from public.members m where m.user_id = member_id and m.household_id = household;
  if not found then
    raise exception 'not_a_member';
  end if;
end
$$;
revoke execute on function public.remove_member(uuid) from public, anon;
grant execute on function public.remove_member(uuid) to authenticated;
