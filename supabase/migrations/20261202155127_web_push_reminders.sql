-- Reminders reach browsers too: the Reminder job now reads each device's platform and, for a
-- web device, the keys it encrypts with, and sends Expo and web devices their own way.

-- A Member's devices as the push jobs need them: [{platform, token}] for Expo devices, plus
-- p256dh and auth for web devices (whose token is the endpoint). Null when they have none.
create function private.push_devices(member_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_agg(
    jsonb_strip_nulls(jsonb_build_object('platform', d.platform, 'token', d.token, 'p256dh', d.p256dh, 'auth', d.auth))
    order by d.updated_at
  )
  from public.devices d
  where d.member_id = push_devices.member_id
$$;
revoke execute on function private.push_devices(uuid) from public, anon, authenticated;
grant execute on function private.push_devices(uuid) to service_role;

-- As before, but each Member's devices come with their platform and, for web devices, keys.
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

-- Watered pushes still go only to Expo devices: a web device's endpoint is not an Expo push
-- token. Otherwise as before.
create or replace function public.claim_watered_pushes()
returns table (watering_id uuid, plant_id uuid, queued_at timestamptz, tokens text[])
language sql volatile security invoker set search_path = '' as $$
  with claimed as (
    delete from public.watered_pushes q where q.watering_id is not null returning q.watering_id, q.queued_at
  )
  select
    w.id,
    w.plant_id,
    c.queued_at,
    coalesce(
      (
        select array_agg(d.token order by d.token)
        from public.members m join public.devices d on d.member_id = m.user_id
        where m.household_id = w.household_id and m.user_id is distinct from w.member_id
          and d.platform <> 'web'
      ),
      '{}'
    )
  from claimed c join public.waterings w on w.id = c.watering_id
  where c.queued_at > now() - interval '1 hour'
$$;
