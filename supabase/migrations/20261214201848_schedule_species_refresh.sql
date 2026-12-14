-- Keeps the species list loaded: Species autocomplete searches it, and until refresh-species has
-- run there are no suggestions at all.
--
-- Every hour pg_cron checks whether the list is empty or older than 30 days, and only then calls
-- refresh-species, with the same Vault secrets as send-reminders (see README). So a new project
-- gets its list within the hour, it is refreshed monthly, and a refresh Pl@ntNet fails is tried
-- again at most once an hour. Until both Vault secrets are set, the job does nothing.

select cron.schedule('refresh-species', '17 * * * *', $$
  select net.http_post(
    url := s.base_url || '/functions/v1/refresh-species',
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || s.service_key),
    body := '{}'::jsonb,
    -- Loading the whole list takes a while.
    timeout_milliseconds := 150000
  )
  from (
    select
      (select decrypted_secret from vault.decrypted_secrets where name = 'functions_base_url') as base_url,
      (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key') as service_key
  ) s
  where s.base_url is not null and s.service_key is not null
    and not exists (select 1 from public.species where refreshed_at > now() - interval '30 days')
$$);
