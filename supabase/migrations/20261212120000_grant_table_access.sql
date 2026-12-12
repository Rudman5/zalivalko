-- Grants the API roles their table access explicitly. The local stack gives anon, authenticated
-- and service_role every privilege on new public tables by default, and earlier migrations only
-- revoked what each role mustn't have. Hosted projects created since late 2026 grant nothing by
-- default, so there every table read failed with "permission denied". These are exactly the
-- grants the local stack ends up with; row-level security still decides which rows each Member
-- sees. New tables must grant their own access (see docs/notes/01-edge-functions.md).

grant select, insert, update, delete on
  public.households, public.members, public.profiles, public.rooms, public.plants,
  public.waterings, public.devices
to authenticated, service_role;

grant select on public.species, public.mutes, public.reminder_snoozes to authenticated;

grant select, insert, update, delete on
  public.species, public.mutes, public.reminder_snoozes, public.reminders_sent,
  public.watered_pushes, public.care_suggestions
to service_role;

-- Locally too, tables created after this get no automatic access, as on hosted projects, so a
-- migration that forgets its grants fails the tests instead of only the hosted app.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
