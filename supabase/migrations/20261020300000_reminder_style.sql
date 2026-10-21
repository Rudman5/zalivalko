-- Reminder style: each Member chooses one Reminder per due Plant (the default) or a single daily
-- digest listing them all. The send-reminders job reads it through reminder_job_state; a digest's
-- Plants are recorded in reminders_sent one by one, like per-Plant Reminders.

alter table public.members
  add column reminder_style text not null default 'plant' check (reminder_style in ('plant', 'digest'));

-- Sets the signed-in Member's Reminder style.
-- Errors: not_in_household, reminder_style_invalid
create function public.set_reminder_style(reminder_style text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if set_reminder_style.reminder_style is null or set_reminder_style.reminder_style not in ('plant', 'digest') then
    raise exception 'reminder_style_invalid';
  end if;
  update public.members m set reminder_style = set_reminder_style.reminder_style
  where m.user_id = (select auth.uid());
  if not found then
    raise exception 'not_in_household';
  end if;
end
$$;
revoke execute on function public.set_reminder_style(text) from public, anon;
grant execute on function public.set_reminder_style(text) to authenticated;

-- As before, plus each Member's reminderStyle.
create or replace function public.reminder_job_state()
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
          where s.member_id = m.user_id and s.day >= current_date - 2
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
