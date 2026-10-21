-- Clearing the other Members' Reminders when a Plant is watered.
--
-- Every Watering, however it was recorded, is queued in watered_pushes. The send-watered-pushes
-- Edge Function sends a silent push about its Plant to the other Members' devices, so they can
-- dismiss that Plant's Reminder. Recording a Watering calls the function straight away, and
-- pg_cron calls it every minute while anything is still queued (when that call was lost, or
-- Expo push couldn't be reached). Both need the Vault secrets that send-reminders uses (see
-- README); until they are set, Waterings stay queued and nothing is sent.

-- Waterings whose silent push hasn't been sent yet. Only the job (with the secret key) reads it.
create table public.watered_pushes (
  watering_id uuid primary key references public.waterings (id) on delete cascade,
  queued_at timestamptz not null default now()
);
alter table public.watered_pushes enable row level security;
revoke all on public.watered_pushes from anon, authenticated;

-- Calls send-watered-pushes with the service role key, if Vault says where and with which key.
-- pg_net sends the request after the calling transaction commits.
create function private.call_send_watered_pushes() returns void
language sql volatile security definer set search_path = '' as $$
  select net.http_post(
    url := s.base_url || '/functions/v1/send-watered-pushes',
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
$$;
revoke execute on function private.call_send_watered_pushes() from public, anon, authenticated;

create function private.queue_watered_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.watered_pushes (watering_id) values (new.id);
  perform private.call_send_watered_pushes();
  return null;
end
$$;
revoke execute on function private.queue_watered_push() from public, anon, authenticated;

create trigger waterings_queue_watered_push
  after insert on public.waterings
  for each row execute function private.queue_watered_push();

-- Takes the queued Waterings off the queue and returns, for each, its Plant and the push tokens
-- of every other Member of its Household. Waterings queued more than an hour ago are dropped
-- unsent: by then the Reminder is stale, or a later one might be dismissed by mistake.
create function public.claim_watered_pushes()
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
      ),
      '{}'
    )
  from claimed c join public.waterings w on w.id = c.watering_id
  where c.queued_at > now() - interval '1 hour'
$$;

-- Puts Waterings whose push couldn't be sent back on the queue, for the next run. Takes
-- [{wateringId, queuedAt}]; Waterings since undone are left out.
create function public.release_watered_pushes(pushes jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.watered_pushes (watering_id, queued_at)
  select (p ->> 'wateringId')::uuid, (p ->> 'queuedAt')::timestamptz
  from jsonb_array_elements(pushes) p
  where exists (select 1 from public.waterings w where w.id = (p ->> 'wateringId')::uuid)
  on conflict do nothing
$$;

revoke execute on function public.claim_watered_pushes(), public.release_watered_pushes(jsonb)
  from public, anon, authenticated;
grant execute on function public.claim_watered_pushes(), public.release_watered_pushes(jsonb)
  to service_role;

select cron.schedule('send-watered-pushes', '* * * * *', $$
  select private.call_send_watered_pushes() where exists (select 1 from public.watered_pushes)
$$);
