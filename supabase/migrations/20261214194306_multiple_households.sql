-- A person can be a Member of several Households, and has one of them open at a time.
--
-- members' key becomes (user_id, household_id). Each person's open Household is kept in
-- private.open_households and returned by private.my_household_id(), so every policy written for
-- one Household still shows only the open one. A person no longer in the Household they opened
-- (they left, or were removed) falls back to the one they joined most recently.
--
-- Reminder settings (time, time zone, style, pause) stay on members but are the person's: the
-- set_* functions already change every row of theirs, and joining copies them. Devices, Mutes,
-- snoozes and sent Reminders belong to the person, so their foreign keys move to auth.users; a
-- trigger removes a left Household's Mutes, snoozes and sent Reminders, and the devices of
-- someone left in no Household, as the cascade from members did before.

-- Per-person tables reference the person, not their one membership.
alter table public.devices drop constraint devices_member_id_fkey,
  add constraint devices_member_id_fkey foreign key (member_id) references auth.users (id) on delete cascade;
alter table public.mutes drop constraint mutes_member_id_fkey,
  add constraint mutes_member_id_fkey foreign key (member_id) references auth.users (id) on delete cascade;
alter table public.reminder_snoozes drop constraint reminder_snoozes_member_id_fkey,
  add constraint reminder_snoozes_member_id_fkey foreign key (member_id) references auth.users (id) on delete cascade;
alter table public.reminders_sent drop constraint reminders_sent_member_id_fkey,
  add constraint reminders_sent_member_id_fkey foreign key (member_id) references auth.users (id) on delete cascade;

alter table public.members drop constraint members_pkey, add primary key (user_id, household_id);

-- The Household each person last opened. Only the functions below read and write it.
create table private.open_households (
  user_id uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade
);
create index open_households_household_id_idx on private.open_households (household_id);
alter table private.open_households enable row level security;
revoke all on private.open_households from public, anon, authenticated;

-- A person's open Household: the one they last opened while they are still in it, else the one
-- they joined most recently. Null for someone in no Household.
create function private.open_household_id(person uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id
  from public.members m
  left join private.open_households o on o.user_id = m.user_id
  where m.user_id = person
  order by (m.household_id = o.household_id) desc nulls last, m.joined_at desc, m.household_id
  limit 1
$$;
revoke execute on function private.open_household_id(uuid) from public, anon, authenticated;

-- The signed-in person's open Household, which every policy scopes to.
create or replace function private.my_household_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select private.open_household_id((select auth.uid()))
$$;

-- Opens one of a person's Households.
create function private.open_household(person uuid, household uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into private.open_households (user_id, household_id) values (person, household)
  on conflict (user_id) do update set household_id = excluded.household_id
$$;
revoke execute on function private.open_household(uuid, uuid) from public, anon, authenticated;

-- Adds a person to a Household, with the Reminder settings of the Household they joined last if
-- any, and opens it. Errors: already_in_household (a Member of it already).
create function private.add_member(person uuid, household uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  begin
    insert into public.members (user_id, household_id, email, reminder_time, time_zone, reminder_style, reminders_paused)
    select person, household, u.email,
      coalesce(o.reminder_time, '19:00'), coalesce(o.time_zone, 'UTC'),
      coalesce(o.reminder_style, 'plant'), coalesce(o.reminders_paused, false)
    from auth.users u
    left join lateral (
      select m.* from public.members m where m.user_id = person order by m.joined_at desc limit 1
    ) o on true
    where u.id = person;
  exception when unique_violation then
    raise exception 'already_in_household';
  end;
  perform private.open_household(person, household);
end
$$;
revoke execute on function private.add_member(uuid, uuid) from public, anon, authenticated;

-- Creates a Household, makes the signed-in person its first Member and opens it.
-- Errors: not_signed_in, household_name_invalid
create or replace function public.create_household(name text) returns public.households
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  trimmed text := btrim(coalesce(name, ''));
  household public.households;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if char_length(trimmed) not between 1 and 60 then
    raise exception 'household_name_invalid';
  end if;

  loop
    begin
      insert into public.households (name, invite_code, created_by)
      values (trimmed, private.new_invite_code(), me)
      returning * into household;
      exit;
    exception when unique_violation then
      -- The invite code was taken; draw another.
    end;
  end loop;

  perform private.add_member(me, household.id);
  return household;
end
$$;

-- Joins the Household whose invite code was typed, and opens it. Case, spaces and dashes are
-- ignored. A wrong code is recorded and returns null (see 20261020150100_limit_wrong_invite_codes.sql).
-- Errors: not_signed_in, already_in_household (a Member of that one already), too_many_attempts.
create or replace function public.join_household(invite_code text) returns public.households
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  code text := upper(regexp_replace(coalesce(invite_code, ''), '[\s-]', '', 'g'));
  household public.households;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;

  -- One join at a time per person, so parallel guesses can't all slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('join_household:' || me::text, 0));

  delete from private.failed_join_attempts
  where user_id = me and attempted_at <= now() - interval '1 hour';
  if (select count(*) from private.failed_join_attempts where user_id = me) >= 5 then
    raise exception 'too_many_attempts';
  end if;

  select * into household from public.households h where h.invite_code = code;
  if not found then
    insert into private.failed_join_attempts (user_id) values (me);
    return null;
  end if;

  perform private.add_member(me, household.id);
  return household;
end
$$;

-- The signed-in person's Households, A to Z, with the open one marked.
create function public.my_households() returns table (id uuid, name text, open boolean)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.id = private.my_household_id()
  from public.members m join public.households h on h.id = m.household_id
  where m.user_id = (select auth.uid())
  order by lower(h.name), h.id
$$;
revoke execute on function public.my_households() from public, anon;
grant execute on function public.my_households() to authenticated;

-- Opens another of the signed-in person's Households.
-- Errors: not_signed_in, not_a_member
create function public.switch_household(household_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if not exists (
    select 1 from public.members m where m.user_id = me and m.household_id = switch_household.household_id
  ) then
    raise exception 'not_a_member';
  end if;
  perform private.open_household(me, switch_household.household_id);
end
$$;
revoke execute on function public.switch_household(uuid) from public, anon;
grant execute on function public.switch_household(uuid) to authenticated;

-- Which of the signed-in person's Households a Plant is in, or null: a Reminder can be for a
-- Plant of a Household they don't have open.
create function public.household_of_plant(plant_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.household_id
  from public.plants p join public.members m on m.household_id = p.household_id
  where p.id = household_of_plant.plant_id and m.user_id = (select auth.uid())
$$;
revoke execute on function public.household_of_plant(uuid) from public, anon;
grant execute on function public.household_of_plant(uuid) to authenticated;

-- Records a Watering of a Plant in any of the signed-in person's Households, so a Reminder's
-- Watered button works for a Household they don't have open. Otherwise as before: recording the
-- same id twice is harmless.
-- Errors: plant_not_found, watering_not_found (the id is another Household's Watering).
create or replace function public.record_watering(watering_id uuid, plant_id uuid, watered_at timestamptz)
returns public.waterings
language plpgsql security definer set search_path = '' as $$
declare
  household uuid := public.household_of_plant(record_watering.plant_id);
  recorded public.waterings;
begin
  if household is null then
    raise exception 'plant_not_found';
  end if;
  insert into public.waterings (id, household_id, plant_id, member_id, watered_at)
  values (
    record_watering.watering_id,
    household,
    record_watering.plant_id,
    (select auth.uid()),
    least(record_watering.watered_at, now())
  )
  on conflict (id) do nothing;

  select w.* into recorded from public.waterings w
  where w.id = record_watering.watering_id and w.household_id = household;
  if not found then
    raise exception 'watering_not_found';
  end if;
  return recorded;
end
$$;
revoke execute on function public.record_watering(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.record_watering(uuid, uuid, timestamptz) to authenticated;

-- Leaves the person's open Household; the next one opens instead. As before, the last Member
-- leaving deletes the Household, and a creator who leaves hands the role over.
-- Errors: not_in_household, household_would_be_deleted
-- Returns the id of the Household it deleted, or null if other Members remain.
create or replace function public.leave_household(member_id uuid, delete_household boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  household uuid := private.open_household_id(member_id);
  remaining int;
begin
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

  delete from public.members m where m.user_id = member_id and m.household_id = household;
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
-- As before, only the leave-household Edge Function (the secret key) may call it: it passes the
-- verified caller's own id, so nobody can make someone else leave.
revoke execute on function public.leave_household(uuid, boolean) from public, anon, authenticated;
grant execute on function public.leave_household(uuid, boolean) to service_role;

-- The creator of the signed-in person's open Household removes another Member from it.
-- Errors: not_signed_in, not_household_creator, cannot_remove_yourself, not_a_member
create or replace function public.remove_member(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  household uuid := private.my_household_id();
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if not exists (select 1 from public.households h where h.id = household and h.created_by = me) then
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

-- What leaving takes with it: the person's Mutes, snoozes and sent Reminders for that
-- Household's Plants, and their devices once they are in no Household.
create function private.forget_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.mutes x using public.plants p
  where x.member_id = old.user_id and p.id = x.plant_id and p.household_id = old.household_id;
  delete from public.reminder_snoozes x using public.plants p
  where x.member_id = old.user_id and p.id = x.plant_id and p.household_id = old.household_id;
  delete from public.reminders_sent x using public.plants p
  where x.member_id = old.user_id and p.id = x.plant_id and p.household_id = old.household_id;
  if not exists (select 1 from public.members m where m.user_id = old.user_id) then
    delete from public.devices d where d.member_id = old.user_id;
  end if;
  return old;
end
$$;
revoke execute on function private.forget_membership() from public, anon, authenticated;
create trigger members_forget_membership after delete on public.members
  for each row execute function private.forget_membership();

-- One row per person, as before: a person in several Households has one pause and one set of
-- Mutes (each for a Plant of one of their Households).
create or replace function public.reminder_job_mutes()
returns table (member_id uuid, paused boolean, muted_plant_ids uuid[])
language sql stable security invoker set search_path = '' as $$
  select
    m.user_id,
    bool_or(m.reminders_paused),
    coalesce((select array_agg(x.plant_id order by x.created_at) from public.mutes x where x.member_id = m.user_id), '{}')
  from public.members m
  where exists (select 1 from public.devices d where d.member_id = m.user_id)
  group by m.user_id
$$;

-- As before, but a Member's recently sent Reminders are only this Household's, so a digest sent
-- for one Household doesn't hold back another's.
create or replace function public.reminder_job_state(now timestamptz)
returns table (household_id uuid, winter jsonb, members jsonb, plants jsonb)
language sql stable security invoker set search_path = '' as $$
  select
    h.id,
    jsonb_build_object(
      'start', jsonb_build_object('month', h.winter_start_month, 'day', h.winter_start_day),
      'end', jsonb_build_object('month', h.winter_end_month, 'day', h.winter_end_day)
    ),
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.user_id,
        'reminderTime', to_char(m.reminder_time, 'HH24:MI'),
        'timeZone', m.time_zone,
        'reminderStyle', m.reminder_style,
        'devices', private.push_devices(m.user_id),
        'sent', (
          select coalesce(jsonb_agg(jsonb_build_object('plantId', s.plant_id, 'day', s.day)), '[]')
          from public.reminders_sent s join public.plants sp on sp.id = s.plant_id
          where s.member_id = m.user_id and sp.household_id = h.id
            and s.day >= (reminder_job_state.now at time zone 'UTC')::date - 2
        )
      ) order by m.joined_at), '[]')
      from public.members m
      where m.household_id = h.id and exists (select 1 from public.devices d where d.member_id = m.user_id)
    ),
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'roomName', r.name,
        'intervals', jsonb_build_object('summer', p.summer_interval_days, 'winter', p.winter_interval_days),
        'lastWateredAt', (select max(w.watered_at) from public.waterings w where w.plant_id = p.id)
      ) order by p.name), '[]')
      from public.plants p join public.rooms r on r.id = p.room_id
      where p.household_id = h.id
    )
  from public.households h
  where exists (
    select 1 from public.members m join public.devices d on d.member_id = m.user_id
    where m.household_id = h.id
  )
$$;

-- As before, but the waterer's email is the one from the Watering's Household: a person in
-- several Households has a members row in each.
create or replace function public.claim_watered_pushes()
returns table (
  watering_id uuid, plant_id uuid, queued_at timestamptz, plant_name text, watered_by text, devices jsonb
)
language sql volatile security invoker set search_path = '' as $$
  with claimed as (
    delete from public.watered_pushes q where q.watering_id is not null returning q.watering_id, q.queued_at
  )
  select
    w.id,
    w.plant_id,
    c.queued_at,
    p.name,
    coalesce(
      (select pr.display_name from public.profiles pr where pr.user_id = w.member_id),
      (select m.email from public.members m where m.user_id = w.member_id and m.household_id = w.household_id)
    ),
    coalesce(
      (
        select jsonb_agg(d.device order by d.device ->> 'token')
        from public.members m
        cross join lateral jsonb_array_elements(coalesce(private.push_devices(m.user_id), '[]')) as d(device)
        where m.household_id = w.household_id and m.user_id is distinct from w.member_id
          and (
            d.device ->> 'platform' <> 'web'
            or exists (
              select 1 from public.reminders_sent s
              where s.member_id = m.user_id and s.plant_id = w.plant_id
                and s.day = (now() at time zone m.time_zone)::date
            )
          )
      ),
      '[]'
    )
  from claimed c
  join public.waterings w on w.id = c.watering_id
  join public.plants p on p.id = w.plant_id
  where c.queued_at > now() - interval '1 hour'
$$;
