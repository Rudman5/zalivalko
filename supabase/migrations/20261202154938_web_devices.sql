-- Browsers as devices for Reminders, through standard Web Push.
--
-- A web device is a browser's push subscription: its endpoint (the device's identity, in the
-- token column, the same role as an Expo push token) and the subscription's p256dh and auth
-- keys, which the sender needs to encrypt each message. Browser endpoints are longer than
-- Expo tokens, so the length limit goes up.

alter table public.devices
  drop constraint devices_token_check,
  drop constraint devices_platform_check,
  add column p256dh text,
  add column auth text,
  add constraint devices_token_check check (char_length(token) between 1 and 2048),
  add constraint devices_platform_check check (platform in ('android', 'ios', 'web')),
  -- Only a web device has keys, and it always has both.
  add constraint devices_web_keys_check check (
    (platform = 'web') = (p256dh is not null) and (platform = 'web') = (auth is not null)
  );

-- Whether an endpoint is at a browser push service: https, a host that is one of them exactly
-- or a subdomain of one listed with a leading dot, no port, no credentials, then a path.
create function private.is_push_service_endpoint(endpoint text) returns boolean
language sql immutable security invoker set search_path = '' as $$
  select coalesce(
    (
      select h.host in ('fcm.googleapis.com', 'web.push.apple.com')
        or h.host like '%_.push.apple.com'
        or h.host like '%_.push.services.mozilla.com'
        or h.host like '%_.notify.windows.com'
      from (select substring(endpoint from '^https://([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:/\S*)?$') as host) h
    ),
    false
  )
$$;
revoke execute on function private.is_push_service_endpoint(text) from public, anon, authenticated;

-- Registers this browser's push subscription for the signed-in Member, with
-- register_device's rules: if someone else registered it before, it moves to this Member.
-- `endpoint`, `p256dh` and `auth` are as the browser's PushSubscription.toJSON() gives them.
-- Errors: not_in_household, subscription_invalid
create function public.register_web_device(endpoint text, p256dh text, auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members where user_id = (select auth.uid())) then
    raise exception 'not_in_household';
  end if;
  -- The Reminder job posts to the endpoint, so it must be one of the browsers' push services
  -- (the same list as WEB_PUSH_HOSTS in supabase/functions/_shared/web-push.ts): https, no
  -- port or credentials. p256dh is a 65-byte P-256 point and auth 16 bytes, base64url.
  if register_web_device.endpoint is null
    or char_length(register_web_device.endpoint) > 2048
    or not private.is_push_service_endpoint(register_web_device.endpoint)
    or coalesce(register_web_device.p256dh, '') !~ '^[A-Za-z0-9_-]{87}=?$'
    or coalesce(register_web_device.auth, '') !~ '^[A-Za-z0-9_-]{22}(==)?$' then
    raise exception 'subscription_invalid';
  end if;
  insert into public.devices (token, member_id, platform, p256dh, auth)
  values (
    register_web_device.endpoint, (select auth.uid()), 'web', register_web_device.p256dh, register_web_device.auth
  )
  on conflict on constraint devices_pkey do update
    set member_id = excluded.member_id, platform = excluded.platform, p256dh = excluded.p256dh,
      auth = excluded.auth, updated_at = now();
end
$$;
revoke execute on function public.register_web_device(text, text, text) from public, anon;
grant execute on function public.register_web_device(text, text, text) to authenticated;
