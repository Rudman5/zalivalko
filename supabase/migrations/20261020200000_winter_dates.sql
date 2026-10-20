-- The Household's Winter: the part of the year when Plants use their winter Watering interval.
--
-- Stored as the month and day of its first and last day (both inclusive); it may wrap past New
-- Year, and may end on 29 February. Any Member can change it through set_winter, since
-- households has no update policy. Due dates are worked out from these dates by the Watering
-- rules, not stored.

-- Whether month and day name a real day of the year, 29 February included (2000 was a leap year).
create function private.is_month_day(month int, day int) returns boolean
language sql immutable set search_path = '' as $$
  -- CASE, so make_date never sees a month it would reject.
  select case
    when month between 1 and 12
      then day between 1 and extract(day from make_date(2000, month, 1) + interval '1 month - 1 day')::int
    else false
  end
$$;
revoke execute on function private.is_month_day(int, int) from public;
-- The households check constraint calls it as whoever writes the row.
grant execute on function private.is_month_day(int, int) to authenticated;

alter table public.households
  add column winter_start_month int not null default 11,
  add column winter_start_day int not null default 1,
  add column winter_end_month int not null default 2,
  add column winter_end_day int not null default 28,
  add constraint winter_dates_invalid check (
    private.is_month_day(winter_start_month, winter_start_day)
    and private.is_month_day(winter_end_month, winter_end_day)
  );

-- Sets the signed-in Member's Household's Winter dates. Returns the Household.
-- Errors: not_in_household, winter_dates_invalid
create function public.set_winter(start_month int, start_day int, end_month int, end_day int)
returns public.households
language plpgsql security definer set search_path = '' as $$
declare
  household public.households;
begin
  if (select private.my_household_id()) is null then
    raise exception 'not_in_household';
  end if;
  if not coalesce(
    private.is_month_day(start_month, start_day) and private.is_month_day(end_month, end_day),
    false
  ) then
    raise exception 'winter_dates_invalid';
  end if;

  update public.households h
  set winter_start_month = start_month,
      winter_start_day = start_day,
      winter_end_month = end_month,
      winter_end_day = end_day
  where h.id = (select private.my_household_id())
  returning h.* into household;
  return household;
end
$$;
revoke execute on function public.set_winter(int, int, int, int) from public, anon;
grant execute on function public.set_winter(int, int, int, int) to authenticated;
