-- Display names: what other Members see instead of an email.
--
-- A person chooses their display name right after their first sign-in, before they belong to a
-- Household, so it lives in its own table keyed by the person rather than on members.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40)
);

alter table public.profiles enable row level security;

-- A person reads their own profile and those of their Household's Members.
create policy "People read their own and their Household's profiles" on public.profiles
  for select to authenticated using (
    user_id = (select auth.uid())
    or user_id in (
      select m.user_id from public.members m where m.household_id = (select private.my_household_id())
    )
  );

-- No insert, update or delete policies: writes go through set_display_name.
revoke all on public.profiles from anon;

-- Errors: not_signed_in, display_name_invalid
create function public.set_display_name(display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  trimmed text := btrim(coalesce(display_name, ''));
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if char_length(trimmed) not between 1 and 40 then
    raise exception 'display_name_invalid';
  end if;

  insert into public.profiles (user_id, display_name) values (me, trimmed)
  on conflict (user_id) do update set display_name = excluded.display_name;
  return trimmed;
end
$$;
revoke execute on function public.set_display_name(text) from public, anon;
grant execute on function public.set_display_name(text) to authenticated;
