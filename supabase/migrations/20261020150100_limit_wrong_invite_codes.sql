-- Limits wrong invite codes, so nobody can guess their way into a Household.
--
-- Each wrong code a person types is recorded. After 5 within an hour, join_household refuses
-- with too_many_attempts without looking at the code. Counts are per person: one person's
-- wrong codes, or someone else joining, never affect anyone else.
--
-- A raised error rolls back the whole call, recording included, so a wrong code no longer
-- raises invalid_invite_code: join_household records it and returns null (which the API sends
-- as a row whose fields are all null), and the app's data layer turns that into
-- invalid_invite_code.

-- In the private schema, which the API doesn't expose, with no grants and no policies:
-- only join_household (SECURITY DEFINER) reads and writes it.
create table private.failed_join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index failed_join_attempts_user_id_idx on private.failed_join_attempts (user_id, attempted_at);
alter table private.failed_join_attempts enable row level security;
revoke all on private.failed_join_attempts from public, anon, authenticated;

-- Errors: not_signed_in, already_in_household, too_many_attempts.
-- Returns null when the code matches no Household (see above).
create or replace function public.join_household(invite_code text) returns public.households
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  code text := upper(regexp_replace(coalesce(invite_code, ''), '[\s-]', '', 'g'));
  household public.households;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if exists (select 1 from public.members where user_id = me) then
    raise exception 'already_in_household';
  end if;

  -- One join at a time per person, so parallel guesses can't all slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('join_household:' || me::text, 0));

  delete from private.failed_join_attempts
  where user_id = me and attempted_at <= now() - interval '1 hour';
  if (select count(*) from private.failed_join_attempts where user_id = me) >= 5 then
    raise exception 'too_many_attempts';
  end if;

  select * into household from public.households h where h.invite_code = code;
  if not found then
    insert into private.failed_join_attempts (user_id) values (me);
    return null;
  end if;

  begin
    insert into public.members (user_id, household_id, email)
    select me, household.id, u.email from auth.users u where u.id = me;
  exception when unique_violation then
    raise exception 'already_in_household';
  end;

  return household;
end
$$;
revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.join_household(text) to authenticated;
