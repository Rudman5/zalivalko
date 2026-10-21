# Storage: Plant photos

Policies and API behaviour verified against local Supabase; the React Native side was checked by hand.

## Policies (`plant-photos/<household_id>/…`)
- Compare the first folder as text (`(storage.foldername(name))[1] in (… id::text …)`). Casting it to uuid turns a bad path into a 400 "invalid input syntax for type uuid" instead of an RLS denial.
- A non-member's `remove([path])` returns `{ data: [], error: null }`: RLS filters silently. Assert on `data.length` and that the file still exists.
- `upload(…, { upsert: true })` over an existing object needs SELECT and UPDATE policies.
- A bucket's `file_size_limit` must not exceed the global `[storage] file_size_limit` in `config.toml`.

## Deleting
SQL can't delete Storage objects: `delete from storage.objects` raises "Direct deletion from storage tables is not allowed. Use the Storage API instead." (trigger `storage.protect_delete`). A cascade never removes photos, so deleting a Household goes through the `leave-household` Edge Function and tests clean up through the API. `list()` is one level deep; folders come back with `id === null`.

## React Native
- Upload an ArrayBuffer (`new File(uri).arrayBuffer()` from expo-file-system), not a Blob or FormData: `fetch(uri).blob()` uploads are widely reported to produce 0-byte files.
- Use expo-crypto's `randomUUID()`; `crypto.randomUUID` on Hermes is unverified.
- Signed URLs differ every time, so give expo-image a stable `cacheKey` (the storage path). A new photo gets a new path, so the cache invalidates naturally; never upsert a photo over the same path.
- Android may kill the app while the camera is open: `ImagePicker.getPendingResultAsync()` recovers the result (from the docs, unverified).
- `mediaTypes` takes `'images'`; `MediaTypeOptions` is deprecated. The Android 13+ photo picker needs no permission.
