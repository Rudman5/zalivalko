-- Local only. Lets pg_cron call the send-reminders Edge Function (see the reminders migration).
-- From inside the database container, the API gateway is http://kong:8000. The secret must match
-- CRON_SECRET in supabase/functions/.env.
select vault.create_secret('http://kong:8000', 'functions_base_url');
select vault.create_secret('local-cron-secret', 'cron_secret');
