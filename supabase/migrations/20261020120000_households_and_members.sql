-- Households and their Members.
--
-- A Member belongs to exactly one Household (members.user_id is the primary key) and can only
-- see that Household's data. Every later table carries a household_id and reuses
-- private.my_household_id() in its row-level security policies.
--
-- Members never insert into these tables directly: creating and joining go through the
-- create_household and join_household functions below, which check the rules.

-- Helpers that row-level security policies call. Not exposed through the API.
create schema private;
grant usage on schema private to authenticated;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  -- Short and human-readable, so it can be read out loud: 6 characters, no 0/O or 1/I.
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  -- Copied from the sign-in email, so other Members can tell who is who.
  email text not null,
  joined_at timestamptz not null default now()
);
create index members_household_id_idx on public.members (household_id);

-- The signed-in person's Household, or null. SECURITY DEFINER so policies on members
-- can call it without recursing into members' own policy.
create function private.my_household_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.members where user_id = (select auth.uid())
$$;
revoke execute on function private.my_household_id() from public;
grant execute on function private.my_household_id() to authenticated;

alter table public.households enable row level security;
alter table public.members enable row level security;

create policy "Members read their own Household" on public.households
  for select to authenticated using (id = (select private.my_household_id()));

create policy "Members read their Household's Members" on public.members
  for select to authenticated using (household_id = (select private.my_household_id()));

-- No insert, update or delete policies: writes go through the functions below.
revoke all on public.households, public.members from anon;

create function private.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 characters
  bytes bytea := extensions.gen_random_bytes(6);
  code text := '';
begin
  for i in 0..5 loop
    code := code || substr(alphabet, get_byte(bytes, i) % 32 + 1, 1);
  end loop;
  return code;
end
$$;
revoke execute on function private.new_invite_code() from public;

-- Errors are raised with a stable message the app maps to a screen message:
--   not_signed_in, household_name_invalid, already_in_household, invalid_invite_code

create function public.create_household(name text) returns public.households
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  trimmed text := btrim(coalesce(name, ''));
  household public.households;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if char_length(trimmed) not between 1 and 60 then
    raise exception 'household_name_invalid';
  end if;
  if exists (select 1 from public.members where user_id = me) then
    raise exception 'already_in_household';
  end if;

  loop
    begin
      insert into public.households (name, invite_code, created_by)
      values (trimmed, private.new_invite_code(), me)
      returning * into household;
      exit;
    exception when unique_violation then
      -- The invite code was taken; draw another.
    end;
  end loop;

  begin
    insert into public.members (user_id, household_id, email)
    select me, household.id, u.email from auth.users u where u.id = me;
  exception when unique_violation then
    -- A concurrent create or join won the race.
    raise exception 'already_in_household';
  end;

  return household;
end
$$;
revoke execute on function public.create_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;

-- Joins the Household whose invite code was typed. Case, spaces and dashes are ignored.
create function public.join_household(invite_code text) returns public.households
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

  select * into household from public.households h where h.invite_code = code;
  if not found then
    raise exception 'invalid_invite_code';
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
