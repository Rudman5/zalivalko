-- claim_watered_pushes shaped each device's JSON itself, a copy of private.push_devices. It now
-- takes each other Member's devices from private.push_devices, keeping a web device only when
-- that Member was sent a Reminder for the Plant on their current day. Otherwise as before.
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
      (select m.email from public.members m where m.user_id = w.member_id)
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
