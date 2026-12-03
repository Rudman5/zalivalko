-- Watered pushes reach browsers too. A browser can't get a silent push (iOS revokes
-- subscriptions whose pushes show nothing), so its watered push replaces the Reminder it shows,
-- and goes only where there is one: to a Member's web devices only when that Member was sent a
-- Reminder (per-Plant or in a digest) for the Plant on their current day. Their Android devices
-- get the silent push as before. The push names the Plant and who watered it.

-- The return type changes (devices with their platform and keys instead of tokens, plus the
-- Plant's Name and the waterer's name), so the function is dropped and made again.
drop function public.claim_watered_pushes();

-- Takes the queued Waterings off the queue and returns, for each, its Plant and Name, the
-- waterer's display name (their email if they have none, null if they left), and the devices
-- of every other Member of its Household to push to, shaped as private.push_devices shapes
-- them. Waterings queued more than an hour ago are dropped unsent, as before.
create function public.claim_watered_pushes()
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
        select jsonb_agg(
          jsonb_strip_nulls(jsonb_build_object('platform', d.platform, 'token', d.token, 'p256dh', d.p256dh, 'auth', d.auth))
          order by d.token
        )
        from public.members m join public.devices d on d.member_id = m.user_id
        where m.household_id = w.household_id and m.user_id is distinct from w.member_id
          and (
            d.platform <> 'web'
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

revoke execute on function public.claim_watered_pushes() from public, anon, authenticated;
grant execute on function public.claim_watered_pushes() to service_role;
