-- Tomorrow on a Reminder: a snooze delays one Member's Reminder for one Plant until their
-- Reminder time after `through`, a calendar day on their own clock. Other Members are unaffected.

create table public.reminder_snoozes (
  member_id uuid not null references public.members (user_id) on delete cascade,
  plant_id uuid not null references public.plants (id) on delete cascade,
  through date not null,
  primary key (member_id, plant_id)
);
create index reminder_snoozes_plant_id_idx on public.reminder_snoozes (plant_id);

alter table public.reminder_snoozes enable row level security;
revoke all on public.reminder_snoozes from anon, authenticated;
grant select on public.reminder_snoozes to authenticated;

create policy "Members read their own snoozes" on public.reminder_snoozes
  for select to authenticated using (member_id = (select auth.uid()));

-- Snoozes the signed-in Member's Reminder for a Plant of their Household through `through`
-- (the day they tapped Tomorrow, on their clock). Tapping again moves it on.
-- Errors: plant_not_found
create function public.snooze_reminder(plant_id uuid, through date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.plants p join public.members m on m.household_id = p.household_id
    where p.id = snooze_reminder.plant_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'plant_not_found';
  end if;
  insert into public.reminder_snoozes (member_id, plant_id, through)
  values ((select auth.uid()), snooze_reminder.plant_id, snooze_reminder.through)
  on conflict on constraint reminder_snoozes_pkey do update set through = excluded.through;
end
$$;
revoke execute on function public.snooze_reminder(uuid, date) from public, anon;
grant execute on function public.snooze_reminder(uuid, date) to authenticated;

-- All snoozes, for the send-reminders job. At most one per Member and Plant, and one that is
-- over no longer matters to the Reminder plan, so none need cleaning up. Kept apart from
-- reminder_job_state so each can change on its own.
create function public.reminder_job_snoozes()
returns table (member_id uuid, plant_id uuid, through date)
language sql stable security invoker set search_path = '' as $$
  select s.member_id, s.plant_id, s.through from public.reminder_snoozes s
$$;
revoke execute on function public.reminder_job_snoozes() from public, anon, authenticated;
grant execute on function public.reminder_job_snoozes() to service_role;
