-- Mutes and paused Reminders.
--
-- A Member can Mute a Plant (no Reminders for it) or pause all their Reminders (e.g. on
-- holiday). Both affect only that Member; Muted Plants still appear in everyone's Agenda.

-- Whether the Member has paused all their Reminders.
alter table public.members add column reminders_paused boolean not null default false;

-- Pauses or resumes the signed-in Member's Reminders.
-- Errors: not_in_household
create function public.set_reminders_paused(paused boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.members m set reminders_paused = set_reminders_paused.paused
  where m.user_id = (select auth.uid());
  if not found then
    raise exception 'not_in_household';
  end if;
end
$$;
revoke execute on function public.set_reminders_paused(boolean) from public, anon;
grant execute on function public.set_reminders_paused(boolean) to authenticated;

-- A Member's Mute of one Plant. Leaving the Household or deleting the Plant removes it.
create table public.mutes (
  member_id uuid not null references public.members (user_id) on delete cascade,
  plant_id uuid not null references public.plants (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, plant_id)
);
create index mutes_plant_id_idx on public.mutes (plant_id);

alter table public.mutes enable row level security;
revoke all on public.mutes from anon;
-- Writes go through set_plant_muted.
revoke insert, update, delete on public.mutes from authenticated;

create policy "Members read their own Mutes" on public.mutes
  for select to authenticated using (member_id = (select auth.uid()));

-- Mutes or unmutes one of the Household's Plants for the signed-in Member; doing it twice is
-- harmless.
-- Errors: not_in_household, plant_not_found
create function public.set_plant_muted(plant_id uuid, muted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.members where user_id = me) then
    raise exception 'not_in_household';
  end if;
  if not exists (
    select 1 from public.plants p
    where p.id = set_plant_muted.plant_id and p.household_id = private.my_household_id()
  ) then
    raise exception 'plant_not_found';
  end if;
  if muted then
    insert into public.mutes (member_id, plant_id) values (me, set_plant_muted.plant_id)
    on conflict do nothing;
  else
    delete from public.mutes m where m.member_id = me and m.plant_id = set_plant_muted.plant_id;
  end if;
end
$$;
revoke execute on function public.set_plant_muted(uuid, boolean) from public, anon;
grant execute on function public.set_plant_muted(uuid, boolean) to authenticated;

-- For the send-reminders job: each Member's pause and Mutes, for the Members who have a device.
create function public.reminder_job_mutes()
returns table (member_id uuid, paused boolean, muted_plant_ids uuid[])
language sql stable security invoker set search_path = '' as $$
  select
    m.user_id,
    m.reminders_paused,
    coalesce((select array_agg(x.plant_id order by x.created_at) from public.mutes x where x.member_id = m.user_id), '{}')
  from public.members m
  where exists (select 1 from public.devices d where d.member_id = m.user_id)
$$;
revoke execute on function public.reminder_job_mutes() from public, anon, authenticated;
grant execute on function public.reminder_job_mutes() to service_role;
