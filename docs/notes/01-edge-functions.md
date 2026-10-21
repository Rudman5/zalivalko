# Edge Functions

- A function can import app code outside `supabase/` by relative path (`../../../src/watering-rules/index.ts`), including that file's own relative `.ts` imports. Verified with the local edge runtime (1.77, Deno 2.1). That code must stay pure: explicit `.ts` extensions, no packages, no Node/Deno/React Native globals, no I/O (`pnpm check:rules` enforces it for `src/watering-rules/`).
- Locally, the edge runtime container gets the list of functions and one bind mount per imported file outside `supabase/functions`, fixed when it is created. An editor that saves by replacing a file leaves the mount on the old copy (verified). `pnpm test` runs `scripts/restart-functions.mjs` to fix both; run it yourself before calling a function by hand.
- Deploy with `pnpm exec supabase functions deploy <name> --use-api`: it bundles on Supabase's side without Docker and supports imports from outside `supabase/`.
- `_shared/` (underscore) is Supabase's documented place for code only functions use; it is never deployed as a function.
- `supabase/functions/.env` (git-ignored) is loaded automatically by `supabase start` (verified); restart Supabase after editing it. From inside the edge runtime, the host machine is `host.docker.internal` (verified on Docker Desktop).
- Functions read `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from their environment (injected locally and hosted). Inside Docker `SUPABASE_URL` is `http://kong:8000`.
- Sign-in keys: the publishable key `sb_publishable_…` is not a JWT. With `verify_jwt = true` (the default) a function needs a real JWT: a Member's access token or the service role key.
