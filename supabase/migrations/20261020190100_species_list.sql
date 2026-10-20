-- A cached copy of Pl@ntNet's species list, for autocompleting a Plant's Species.
--
-- Pl@ntNet has no fuzzy search, and its API key must stay on the server, so the
-- refresh-species Edge Function loads the whole list here (save_species, then
-- remove_species_not_refreshed_since) and Members search it with search_species. The list is
-- the same for everyone, so it isn't scoped to a Household.

create extension if not exists pg_trgm with schema extensions;

-- array_to_string is only stable in general, but immutable for text, which a generated
-- column needs.
create function private.join_names(names text[]) returns text
language sql immutable parallel safe set search_path = '' as $$
  select array_to_string(names, ' ')
$$;
-- refresh-species writes the table as service_role, which computes the generated column.
grant usage on schema private to service_role;
grant execute on function private.join_names(text[]) to service_role;

create table public.species (
  scientific_name text primary key,
  -- English common names, as Pl@ntNet lists them.
  common_names text[] not null default '{}',
  -- Every name, lower case, for the substring search.
  search_text text not null generated always as (
    lower(scientific_name || ' ' || private.join_names(common_names))
  ) stored,
  -- When a refresh last saw this species. A complete refresh removes the ones it didn't see.
  refreshed_at timestamptz not null
);
create index species_search_text_idx on public.species using gin (search_text extensions.gin_trgm_ops);

alter table public.species enable row level security;
-- Members only search it; refresh-species writes it with the secret key.
revoke all on public.species from anon, authenticated;
grant select on public.species to authenticated;
create policy "Members search the species list" on public.species
  for select to authenticated using (true);

-- Up to max_results Species whose scientific or common name contains query (at least 2
-- characters, any case). Scientific names starting with it come first, then names with a word
-- starting with it, then the rest. common_name is the matching common name if there is one,
-- else the first.
create function public.search_species(query text, max_results int default 20)
returns table (scientific_name text, common_name text)
language sql stable security invoker set search_path = '' as $$
  with q as (
    -- Escape LIKE's wildcards, so they match literally.
    select replace(replace(replace(lower(btrim(query)), '\', '\\'), '%', '\%'), '_', '\_') as pattern
  )
  select
    s.scientific_name,
    coalesce(
      (
        select c.name
        from unnest(s.common_names) with ordinality as c (name, position)
        where lower(c.name) like '%' || q.pattern || '%'
        order by (' ' || lower(c.name)) like '% ' || q.pattern || '%' desc, c.position
        limit 1
      ),
      s.common_names[1]
    )
  from public.species s, q
  where char_length(btrim(query)) >= 2
    and s.search_text like '%' || q.pattern || '%'
  order by
    case
      when lower(s.scientific_name) like q.pattern || '%' then 0
      when ' ' || s.search_text like '% ' || q.pattern || '%' then 1
      else 2
    end,
    s.scientific_name
  limit least(greatest(max_results, 1), 50)
$$;
revoke execute on function public.search_species(text, int) from public, anon;
grant execute on function public.search_species(text, int) to authenticated;

-- Adds or updates species from a page of Pl@ntNet's list:
-- [{ "scientificName": text, "commonNames": [text] }], marking them refreshed at refreshed_at.
-- Returns how many were saved.
create function public.save_species(species_page jsonb, refreshed_at timestamptz) returns int
language sql volatile security invoker set search_path = '' as $$
  with saved as (
    insert into public.species (scientific_name, common_names, refreshed_at)
    -- A name listed twice in one page would make the upsert touch a row twice.
    select distinct on (name) name, names, save_species.refreshed_at
    from (
      select
        btrim(s ->> 'scientificName') as name,
        -- Once each, in Pl@ntNet's order.
        array(
          select btrim(c.name)
          from jsonb_array_elements_text(coalesce(s -> 'commonNames', '[]')) with ordinality as c (name, position)
          where btrim(c.name) <> ''
          group by btrim(c.name)
          order by min(c.position)
        ) as names
      from jsonb_array_elements(save_species.species_page) as s
    ) as page
    where coalesce(name, '') <> ''
    order by name
    on conflict (scientific_name) do update
      set common_names = excluded.common_names, refreshed_at = excluded.refreshed_at
    returning 1
  )
  select count(*)::int from saved
$$;

-- Removes the species a complete refresh started at refreshed_at didn't see. Returns how many.
create function public.remove_species_not_refreshed_since(refreshed_at timestamptz) returns int
language sql volatile security invoker set search_path = '' as $$
  with removed as (
    delete from public.species
    where species.refreshed_at < remove_species_not_refreshed_since.refreshed_at
    returning 1
  )
  select count(*)::int from removed
$$;

revoke execute on function public.save_species(jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function public.remove_species_not_refreshed_since(timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_species(jsonb, timestamptz) to service_role;
grant execute on function public.remove_species_not_refreshed_since(timestamptz) to service_role;
