-- Live updates: the app hears when another Member adds, edits or removes a Room, Plant or
-- Watering, and reloads. Realtime checks each change against the listener's row-level
-- security (the select policies), so Members hear only about their own Household. Removals
-- are the exception: Realtime can't check them, and sends every listener the removed row's id
-- alone, so the app treats any change as "reload" and never shows the payload.
alter publication supabase_realtime add table public.rooms, public.plants, public.waterings;
