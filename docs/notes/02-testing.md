# Integration tests against local Supabase

The harness itself is in `tests/integration/helpers.ts` and `global-setup.ts`; these are the reasons behind it.

- `supabase start` is idempotent: when the stack runs it prints the status and exits 0 in under a second. A cold start pulls images (minutes the first time).
- Several worktrees at once: claim a db slot (`pnpm db:slot <n>`, see README) instead of sharing project `zalivalko`; two `pnpm test` runs on one database wipe each other's data.
- To start faster, `supabase start -x studio,imgproxy,logflare,vector,supavisor` is safe. Keep `postgres-meta` (`gen types` needs it), `realtime`, `storage-api` and `edge-runtime` (the tests need them).
- `supabase status -o env` prints quoted values and a deprecation warning about `INBUCKET_URL` on stderr: strip the quotes, ignore stderr. Use `SECRET_KEY` (`sb_secret_…`) for the admin client.
- `admin.auth.admin.generateLink({ type: 'magiclink' })` returns `properties.email_otp`, the same 6-digit code the email carries, so tests go through the real `verifyOtp` without Mailpit (verified). Use Mailpit only to test the email itself.
- One Supabase client per person, with `persistSession: false`. Otherwise clients share the default storage key and sessions bleed between them in Node.
- `fileParallelism: false` because each file's `resetData()` wipes the shared database.
- PostgREST refuses a DELETE without a filter: `delete().not('id', 'is', null)`.
- SQL can't delete Storage objects (see 06), so cleanup removes photos through the Storage API first.
- Don't run `supabase db reset` between tests: it restarts containers (about 10 s). Run it after editing migrations.
- Outside services: functions read their base URLs from env (`EXPO_PUSH_URL`, `PLANTNET_API_URL`, …) so a test can point them at a fake on `host.docker.internal`.
