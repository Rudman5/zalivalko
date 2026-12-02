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
  -- Push services are https; p256dh is a 65-byte P-256 point and auth 16 bytes, base64url.
  if register_web_device.endpoint is null
    or register_web_device.endpoint !~ '^https://[^/\s]+/\S*$'
    or char_length(register_web_device.endpoint) > 2048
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
