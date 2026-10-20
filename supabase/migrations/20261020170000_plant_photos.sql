-- Plant photos.
--
-- Each Plant has at most one photo, stored in the private plant-photos bucket (created in
-- 20261020130100_leave_and_remove_members.sql) at <household_id>/<plant_id>/<random>.<ext>.
-- A new photo gets a new path, so caches keyed on the path never show a stale picture.
-- The first folder is the Household: Members can read, add, replace and delete only the
-- objects under their own Household's folder.
--
-- Storage objects can't be deleted from SQL, so the app removes a replaced or deleted Plant's
-- photo through the Storage API, and the leave-household Edge Function removes a deleted
-- Household's photos.

alter table public.plants
  add column photo_path text
    -- Only ever a photo in this Plant's own folder.
    constraint plant_photo_path_invalid check (
      photo_path like household_id::text || '/' || id::text || '/%'
    );

-- Compared as text, not cast to uuid, so a malformed path is an RLS denial, not a 400.
create policy "Members read their Household's photos" on storage.objects
  for select to authenticated using (
    bucket_id = 'plant-photos'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text
  );

create policy "Members add their Household's photos" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'plant-photos'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text
  );

create policy "Members replace their Household's photos" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'plant-photos'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text
  )
  with check (
    bucket_id = 'plant-photos'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text
  );

create policy "Members delete their Household's photos" on storage.objects
  for delete to authenticated using (
    bucket_id = 'plant-photos'
    and (storage.foldername(name))[1] = (select private.my_household_id())::text
  );
