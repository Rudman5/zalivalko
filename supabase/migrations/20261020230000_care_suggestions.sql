-- Care suggestions, cached per Species.
--
-- The care-suggestion Edge Function looks a Species up in Perenual (free tier: 100 requests a
-- day) and Wikipedia once, saves what it found here (save_care_suggestion), and answers later
-- requests for the same Species from here (cached_care_suggestion). A Species with nothing
-- found is cached too, as a row with every field null. Suggestions are the same for
-- everyone, so they aren't scoped to a Household. Only the function, with the secret key,
-- reads and writes them.

create table public.care_suggestions (
  -- The Species' scientific name, trimmed and lower case.
  species_key text primary key check (species_key = lower(btrim(species_key)) and species_key <> ''),
  summer_interval_days int check (summer_interval_days between 1 and 365),
  winter_interval_days int check (winter_interval_days between 1 and 365),
  description text check (char_length(description) <= 2000),
  -- The Wikipedia page the description comes from, for its credit.
  description_url text,
  looked_up_at timestamptz not null default now()
);

alter table public.care_suggestions enable row level security;
revoke all on public.care_suggestions from anon, authenticated;

-- The cached Care suggestion for a Species, or null if it hasn't been looked up.
create function public.cached_care_suggestion(scientific_name text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'summerIntervalDays', c.summer_interval_days,
    'winterIntervalDays', c.winter_interval_days,
    'description', c.description,
    'descriptionUrl', c.description_url,
    'lookedUpAt', c.looked_up_at
  )
  from public.care_suggestions c
  where c.species_key = lower(btrim(scientific_name))
$$;

-- Caches what a lookup found for a Species, replacing an earlier lookup.
create function public.save_care_suggestion(scientific_name text, suggestion jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.care_suggestions as c
    (species_key, summer_interval_days, winter_interval_days, description, description_url, looked_up_at)
  values (
    lower(btrim(scientific_name)),
    (suggestion ->> 'summerIntervalDays')::int,
    (suggestion ->> 'winterIntervalDays')::int,
    suggestion ->> 'description',
    suggestion ->> 'descriptionUrl',
    now()
  )
  on conflict (species_key) do update set
    summer_interval_days = excluded.summer_interval_days,
    winter_interval_days = excluded.winter_interval_days,
    description = excluded.description,
    description_url = excluded.description_url,
    looked_up_at = excluded.looked_up_at
$$;

revoke execute on function public.cached_care_suggestion(text) from public, anon, authenticated;
revoke execute on function public.save_care_suggestion(text, jsonb) from public, anon, authenticated;
grant select, insert, update on public.care_suggestions to service_role;
grant execute on function public.cached_care_suggestion(text) to service_role;
grant execute on function public.save_care_suggestion(text, jsonb) to service_role;
