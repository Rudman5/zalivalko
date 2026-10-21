-- A digest at most once a day per Member.
--
-- The Reminder plan sends a Member who chose the digest no second digest on a day something was
-- already sent to them, so it needs each Member's Reminders sent on recent days. Those were
-- picked relative to the database's own date; they are now picked relative to the instant the
-- job plans for, which it passes in, so the plan and what it knows was sent always agree.

drop function public.reminder_job_state();

-- As before, but with the recently sent Reminders relative to `now`, the job's instant.
create function public.reminder_job_state(now timestamptz)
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
        'devices', (select jsonb_agg(d.token) from public.devices d where d.member_id = m.user_id),
        'sent', (
          select coalesce(jsonb_agg(jsonb_build_object('plantId', s.plant_id, 'day', s.day)), '[]')
          from public.reminders_sent s
          where s.member_id = m.user_id and s.day >= (reminder_job_state.now at time zone 'UTC')::date - 2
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
revoke execute on function public.reminder_job_state(timestamptz) from public, anon, authenticated;
grant execute on function public.reminder_job_state(timestamptz) to service_role;
