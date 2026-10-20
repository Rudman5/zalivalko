# 06: Plant photos

**What to build:** When adding or editing a Plant, a Member can take a photo with the camera or pick one from the gallery. Each Plant has one photo, stored privately for the Household and shown on the Plant page and in lists. A new photo replaces the old one. The camera permission is requested only when the Member first takes a photo.

**Blocked by:** 05 (Add and edit Plants)

**Status:** ready-for-agent

- [ ] Take a photo or pick one from the gallery; it uploads and displays on the Plant
- [ ] Replacing a photo removes the old one from storage
- [ ] Photos are only readable by Members of the Plant's Household (backend integration test)
- [ ] Deleting a Plant deletes its photo
- [ ] Camera permission is requested in context, with an explanation
- [ ] Responsive on phone and tablet

**Handoff from ticket 03:** the private `plant-photos` bucket already exists (created in ticket 03's migration, used by the `leave-household` Edge Function to delete a Household's photos). Don't create it again; add the Member access policies and upload/replace/delete behaviour. Storage objects can't be deleted from SQL, so Plant deletion must remove its photo through the Storage API.
