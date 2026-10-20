-- Daily per-Plant Reminders.
--
-- Each Member has a Reminder time on their device's clock, and registers their devices' push
-- tokens. Every few minutes pg_cron calls the send-reminders Edge Function, which asks the
-- Watering rules' Reminder plan what is due, sends it through Expo push, and records each
-- Reminder in reminders_sent so the same one is never sent twice in a day.

-- Reminder time, as the Member set it, on the clock of their device's time zone.
alter table public.members
  add column reminder_time time not null default '19:00',
  add column time_zone text not null default 'UTC';

-- Sets the signed-in Member's Reminder time and/or time zone; a null argument is left as it is.
-- Errors: not_in_household, time_zone_invalid
create function public.set_reminder_settings(
  reminder_time time default null,
  time_zone text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if set_reminder_settings.time_zone is not null
    and not exists (select 1 from pg_catalog.pg_timezone_names where name = set_reminder_settings.time_zone) then
    raise exception 'time_zone_invalid';
  end if;
  update public.members m
  set reminder_time = coalesce(set_reminder_settings.reminder_time, m.reminder_time),
      time_zone = coalesce(set_reminder_settings.time_zone, m.time_zone)
  where m.user_id = (select auth.uid());
  if not found then
    raise exception 'not_in_household';
  end if;
end
$$;
revoke execute on function public.set_reminder_settings(time, text) from public, anon;
grant execute on function public.set_reminder_settings(time, text) to authenticated;

-- A Member's device that can receive Reminders: its Expo push token. A token belongs to one
-- Member at a time; leaving the Household removes the Member's devices with them.
create table public.devices (
  token text primary key check (char_length(token) between 1 and 400),
  member_id uuid not null references public.members (user_id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  updated_at timestamptz not null default now()
);
create index devices_member_id_idx on public.devices (member_id);

alter table public.devices enable row level security;
revoke all on public.devices from anon;

create policy "Members read their own devices" on public.devices
  for select to authenticated using (member_id = (select auth.uid()));

create policy "Members remove their own devices" on public.devices
  for delete to authenticated using (member_id = (select auth.uid()));

-- Registers this device's push token for the signed-in Member. If someone else was signed in
-- on it before, the token moves to this Member.
-- Errors: not_in_household, plus the table's checks.
create function public.register_device(token text, platform text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members where user_id = (select auth.uid())) then
    raise exception 'not_in_household';
  end if;
  insert into public.devices (token, member_id, platform)
  values (register_device.token, (select auth.uid()), register_device.platform)
  on conflict on constraint devices_pkey do update
    set member_id = excluded.member_id, platform = excluded.platform, updated_at = now();
end
$$;
revoke execute on function public.register_device(text, text) from public, anon;
grant execute on function public.register_device(text, text) to authenticated;

-- Each Reminder sent: a Plant, to a Member, on the Member's calendar day. Only the
-- send-reminders job (with the secret key) reads and writes it.
create table public.reminders_sent (
  member_id uuid not null references public.members (user_id) on delete cascade,
  plant_id uuid not null references public.plants (id) on delete cascade,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, plant_id, day)
);
create index reminders_sent_plant_id_idx on public.reminders_sent (plant_id);
alter table public.reminders_sent enable row level security;
revoke all on public.reminders_sent from anon, authenticated;

-- Everything the send-reminders job needs, one Household per row: its Members who have a
-- device, with their Reminder settings, devices and recently sent Reminders, and its Plants
-- with their Room and last Watering.
create function public.reminder_job_state()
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
revoke execute on function public.reminder_job_state() from public, anon, authenticated;
grant execute on function public.reminder_job_state() to service_role;

-- Records Reminders as sent before they are pushed, so overlapping runs never send one twice.
-- Takes [{memberId, plantId, day}] and returns those not already recorded.
create function public.claim_reminders(reminders jsonb)
returns table (member_id uuid, plant_id uuid, day date)
language sql volatile security invoker set search_path = '' as $$
  insert into public.reminders_sent (member_id, plant_id, day)
  select (r ->> 'memberId')::uuid, (r ->> 'plantId')::uuid, (r ->> 'day')::date
  from jsonb_array_elements(reminders) r
  on conflict do nothing
  returning reminders_sent.member_id, reminders_sent.plant_id, reminders_sent.day
$$;

-- Forgets Reminders whose push failed, so the next run tries again. Takes [{memberId, plantId, day}].
create function public.release_reminders(reminders jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  delete from public.reminders_sent s
  using jsonb_array_elements(reminders) r
  where s.member_id = (r ->> 'memberId')::uuid and s.plant_id = (r ->> 'plantId')::uuid
    and s.day = (r ->> 'day')::date;
  -- A few days are enough to avoid duplicates.
  delete from public.reminders_sent s where s.sent_at < now() - interval '7 days';
$$;

-- Forgets devices that Expo says no longer exist (the app was uninstalled).
create function public.forget_devices(tokens text[]) returns void
language sql volatile security invoker set search_path = '' as $$
  delete from public.devices d where d.token = any (tokens)
$$;

revoke execute on function public.claim_reminders(jsonb), public.release_reminders(jsonb),
  public.forget_devices(text[]) from public, anon, authenticated;
grant execute on function public.claim_reminders(jsonb), public.release_reminders(jsonb),
  public.forget_devices(text[]) to service_role;

-- Every 5 minutes, call send-reminders with the service role key. Its URL and the key come
-- from Vault, so this migration holds no secrets; until both are set (see README), the job does
-- nothing.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('send-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := s.base_url || '/functions/v1/send-reminders',
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || s.service_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  from (
    select
      (select decrypted_secret from vault.decrypted_secrets where name = 'functions_base_url') as base_url,
      (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key') as service_key
  ) s
  where s.base_url is not null and s.service_key is not null
$$);
