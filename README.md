# Zalivalko

A mobile app that reminds a Household when each of its houseplants needs watering. Expo (SDK 58) + Expo Router app in TypeScript, with Supabase as the whole backend. See `GLOSSARY.md` for the domain language and `docs/adr/` for decisions.

## Requirements

Node 24 (`.node-version`), pnpm 9 (`packageManager` in `package.json`), Docker Desktop (running). CI reads the same two versions. On the phone: a development build of Zalivalko (push and Reminder buttons don't work in Expo Go), or the installed preview build to try it against the hosted project. See "Install on Android".

```sh
pnpm install
```

## Commands

| What | Command |
|---|---|
| Start Supabase, point the app at it, start Metro | `pnpm dev` |
| Start / stop local Supabase only | `pnpm db:start` / `pnpm db:stop` |
| Give this worktree its own local Supabase (slot 1-9) / back to the default | `pnpm db:slot <n>` / `pnpm db:slot off` |
| Stop every local Supabase of this app, in any worktree | `pnpm db:stop-all` |
| Re-apply migrations and seed (wipes local data) | `pnpm db:reset` |
| Regenerate database types after a migration | `pnpm db:types` |
| Re-point the app at local Supabase | `pnpm env:local` |
| Typecheck | `pnpm typecheck` |
| All tests (starts Supabase if needed) | `pnpm test` |
| Watering rules unit tests only / watch | `pnpm test:unit` / `pnpm test:watch` |
| House rules, typecheck and unit tests (no Docker; the pre-commit hook) | `pnpm check` |
| `pnpm check`, all tests, generated database types and the website build (what CI runs) | `pnpm check:all` |
| Build the website into `dist/` | `pnpm build:web` |
| Guided setup of hosted Supabase, Expo, Firebase and the APK | `pnpm install:android` |
| Guided setup of the website on Netlify | `pnpm setup:web` |
| Deploy migrations, auth settings and Edge Functions to the linked project (CI does all but auth settings on `main`) | `pnpm deploy:supabase` |
| Build the Android install file (APK, hosted Supabase) | `pnpm build:android` |
| Build the development build (APK, loads JS from Metro) | `pnpm build:android:dev` |

### Running the app on Android

`pnpm dev`, then scan the QR code with the development build installed (`pnpm build:android:dev`; `pnpm start --go` targets Expo Go instead, without push). The phone must be on the same Wi-Fi as this computer. `pnpm env:local` writes `.env.local` with the computer's LAN address, because `127.0.0.1` on the phone is the phone itself. For an Android emulator, run `SUPABASE_HOST=10.0.2.2 pnpm env:local` and restart Metro with `pnpm start --clear`.

### Running the app in a browser

`pnpm dev`, then press `w` (or open http://localhost:8081) to open the website, built from the same code. Where a native API has no web version, a `.web.ts` file beside the module keeps its interface (`src/notifications/reminders.web.ts`, `reminder-action-task.web.ts`, `src/components/photo-files.web.ts`). The session and the offline Watering queue are kept in the browser's storage through AsyncStorage. Reminders aren't on the website yet: the Reminder card, the Reminder settings and Mute are hidden there.

### Reading sign-in codes

Locally, Supabase doesn't send real email. Every sign-in code lands in Mailpit at http://127.0.0.1:54324. Studio (the database UI) is at http://127.0.0.1:54323.

Changes to `supabase/config.toml` or `supabase/templates/` need `pnpm db:stop && pnpm db:start`. Edge Functions can serve stale code: the edge runtime is created with the list of functions and a mount per shared file they import, and a mount keeps the old copy when an editor replaces the file. `pnpm test` runs `scripts/restart-functions.mjs` first, which restarts the edge runtime after any change (and all of Supabase, keeping data, for a new function or newly imported file); run it yourself before trying a function by hand.

### Several worktrees at once

Every worktree shares project `zalivalko` and its ports until one claims a slot: `pnpm db:slot 2` gives it project `zalivalko-s2`, every `5432x` port plus 2000 (API on 56321, Mailpit on 56324) and inspector port 8283. The slot lives in `supabase/.env.local` (not committed), which the Supabase CLI reads as overrides of `config.toml`, so every command works unchanged in it. `pnpm db:slot off` goes back to the default.

## Layout

```
src/app/              Expo Router screens
src/strings.ts        every UI string (English only)
src/components/       shared UI
src/lib/supabase.ts   the app's Supabase client
src/data/             data access layer: typed queries and mutations, shared with the integration tests
src/watering-rules/   pure Watering rules, shared with Edge Functions (*.test.ts beside them)
src/notifications/    notification handling; payloads.ts (pure) is what pushes carry, shared with Edge Functions
src/watering-queue/   offline Watering queue: queue.ts is plain TypeScript (unit-tested), app.ts the app's instance
supabase/             local Supabase config, migrations, email templates, Edge Functions
tests/integration/    tests against local Supabase, signed in as Members
```

`src/watering-rules/` and `src/notifications/payloads.ts` must stay pure so Supabase Edge Functions (Deno) can import them: relative imports with explicit `.ts` extensions, no packages, no I/O. The app reads calendar days with the Watering rules' `localDay` in the device's time zone (`dayHere` in `src/lib/days.ts`), as the Reminder plan does.

## Tests

Two Vitest projects run in one `pnpm test`:

- **unit**: `src/**/*.test.ts`, the Watering rules. No device or network.
- **integration**: `tests/integration/**/*.test.ts`, against the running local Supabase. `tests/integration/helpers.ts` has `signInAsNewPerson()` (a client signed in with a real one-time code), `admin` (bypasses row-level security, for seeding only) and `resetData()` (call from `beforeEach`). Assert through the person's own client, never through `admin`. Each data access function in `src/data/` takes a client, so tests call the same functions the app does.

Every table except `species` (Pl@ntNet's species list, the same for everyone) is scoped to a Household by row-level security, using `private.my_household_id()` in its policies. A person can be a Member of several Households; `private.my_household_id()` is the one they have open, so the app sees one Household at a time, and `switch_household` opens another (ADR 0004). The Reminder job, a Reminder's Watered button and `household_of_plant` work across all of a person's Households. Writes that must check rules (creating or joining a Household) go through Postgres functions called with `rpc`.

Watered taps go through the offline Watering queue (`wateringQueue` in `src/watering-queue/app.ts`): saved in AsyncStorage, sent with a device-generated id through `record_watering` (which records each id once), and retried until the server has them. Screens show pending taps as Waterings. Live updates come from Supabase Realtime on `rooms`, `plants` and `waterings` (`watchHousehold` in `src/data/live.ts`, `useLiveData` in screens), used only as a signal to reload.

The website calls `identify`, `care-suggestion` and `leave-household` straight from the browser, so they answer CORS preflights and send CORS headers (`_shared/cors.ts`). The website's origin is their `ALLOWED_ORIGIN` secret (`pnpm exec supabase secrets set ALLOWED_ORIGIN=https://zalivalko.netlify.app`); unset, as locally, any origin may call.

Leaving a Household goes through the `leave-household` Edge Function, because deleting the last Member's Household must also delete its photos, and SQL can't delete Storage objects. Plant photos live in the private `plant-photos` bucket under `<household_id>/`.

Outside services are reached only from Edge Functions, and tests replace them with fakes: `tests/integration/fake-plantnet.ts` stands in for Pl@ntNet's species list and identify endpoint, `tests/integration/fake-care-sources.ts` for Perenual and Wikipedia, and `send-reminders.test.ts` runs a fake Expo push server.

Screens, notifications and the camera are checked by hand on an Android phone and tablet.

### Checks

`scripts/check-rules.mjs` (`pnpm check:rules`) enforces the house rules a script can check: no `GLOSSARY.md` _Avoid_ words in code (a `glossary-ok: <reason>` comment on the line excuses a genuine false positive), pure Watering rules, migration timestamps and committed migrations left unchanged, and Edge Functions that neither log raw errors nor read request bodies without a limit. Each finding says how to fix it. Committed migrations are those on `CHECK_BASE` (a git ref), else `origin/main`, else `main`. `scripts/check-db-types.mjs` fails when `src/data/database.types.ts` is stale.

`pnpm install` turns on the pre-commit hook in `.githooks/` (it sets `core.hooksPath`), which runs `pnpm check`. `.github/workflows/check.yml` runs `pnpm check:all` on every push and pull request, so a change that breaks the website build fails it. On a push to `main` that passes, its `deploy-web` job deploys the website (see "Website on Netlify").

## Reminders

Every 5 minutes pg_cron calls the `send-reminders` Edge Function with the service role key. It asks the Watering rules' Reminder plan what is due for each Member at their Reminder time, in their device's time zone, sends it through Expo push to their registered `devices`, and records it in `reminders_sent` so it isn't sent twice that day. A Member's Mutes (`mutes`, set with `set_plant_muted`) and pause (`members.reminders_paused`, set with `set_reminders_paused`) reach the plan through `reminder_job_mutes()` and affect only that Member. The job's logic is in `send.ts`, which the integration tests run directly against a fake Expo push server.

The cron job does nothing until two Vault secrets say where to call and with which key. They are not set locally by default, so tests never race it. To get real Reminders from local Supabase (on a development build, see below), run this in Studio's SQL editor once after each `pnpm db:reset`. `http://kong:8000` is the API gateway as seen from the database container, and the key is `SERVICE_ROLE_KEY` from `pnpm exec supabase status -o env`:

```sql
select vault.create_secret('http://kong:8000', 'functions_base_url');
select vault.create_secret('<SERVICE_ROLE_KEY>', 'service_role_key');
```

Hosted, use `https://<project-ref>.supabase.co` and the project's service role key. Debug with `select status_code, content from net._http_response order by id desc limit 5;`. `EXPO_PUSH_URL` in `supabase/functions/.env` points the function at another push server, and `EXPO_ACCESS_TOKEN` is only needed if the Expo project turns on enhanced push security.

Browsers are devices too (`platform = 'web'`, registered with `register_web_device`). The token is the push subscription's endpoint, and the row also holds its `p256dh` and `auth` keys. Only endpoints at the browsers' own push services are accepted. The job sends to them through standard Web Push (`supabase/functions/_shared/web-push.ts`; see `docs/notes/08-web-push.md`), with a JSON payload of title, body and the same `data` as on Android. A Reminder counts as sent if any of the Member's devices got it. Web Push needs a VAPID key pair as function secrets. Without one, browsers get nothing. Make a pair with `pnpm vapid:keys`. Locally, append its output to `supabase/functions/.env` and restart Supabase. Hosted, `pnpm setup:web` makes the pair and sets the secrets (see "Website on Netlify"). The public key is also the website's (`EXPO_PUBLIC_VAPID_PUBLIC_KEY`); `pnpm env:local` copies it from `supabase/functions/.env` into `.env.local`, and makes a pair there first if there is none. `VAPID_SUBJECT` (a `mailto:` or `https:` contact) is optional. The tests make their own key pair.

On the website, Reminders go through a hand-written service worker. Its logic is `src/notifications/web-worker.ts` (unit-tested); `src/notifications/service-worker.ts` wires it to the worker's events, and `pnpm build:worker` bundles both into `public/service-worker.js` (not committed; `pnpm dev` and `pnpm start` run it). The worker shows each Reminder tagged with its Plant's id, so a newer one replaces an older one. It applies watered pushes too (see below). A tap tells the open app where to go (the Plant, or for a digest the Agenda with Watered all at the top, `/?wateredAll=<ids>`), or opens it there. `src/notifications/reminders.web.ts` registers the worker, asks for permission from the Reminders card or Settings, subscribes with the VAPID public key and registers the subscription, again on each start; signing out removes the device and unsubscribes. Desktop browsers get no Reminders (`thisDeviceGets`), so to try it on a laptop, pretend to be the iPhone Home Screen app (iPhone user agent, touch, `navigator.standalone`).

The worker also keeps the app's files, so the Home Screen app opens with no signal (`src/web-app/app-cache.ts`, unit-tested). `pnpm build:web` bundles the worker again after the export, into `dist/service-worker.js`, with every exported file and a version hashed from their contents. A deploy that changes any file changes the worker, so the browser installs it: the new version saves its files in its own cache and deletes the old one. Opening a page asks the network first and falls back to the cached app page when there's no signal, or no answer within 3 seconds on a weak one, so a new deploy is used on the next open. Only the site's own files are cached; Supabase requests go straight to the network. The development worker (`public/service-worker.js`) caches nothing.

Each Reminder has **Watered** and **Tomorrow** buttons that don't open the app. Their logic is in `src/notifications/reminder-actions.ts` (unit-tested); `reminder-action-task.ts` wires it to Expo. Android runs that task headless when a button is tapped with the app closed, so the app's entry is `index.ts`, which loads the task before `expo-router/entry`. Watered goes through the offline Watering queue; Tomorrow records a snooze in `reminder_snoozes`, which the Reminder plan respects. On iOS the buttons don't reach the app while it's closed (not handled in v1).

When a Member records a Watering, however it was recorded, a trigger queues it in `watered_pushes` and calls the `send-watered-pushes` Edge Function, which sends a silent data push about the Plant to the other Members' devices (not the waterer's). The app dismisses that Plant's displayed Reminder (`src/notifications/watered-push.ts`, unit-tested, wired up in `reminder-action-task.ts`). pg_cron calls the function every minute while anything is still queued, so a lost call or an unreachable Expo push is retried; pushes over an hour old are dropped. It uses the same Vault secrets, `EXPO_PUSH_URL` and VAPID keys as `send-reminders`, and its logic is in `send.ts`, tested against a fake Expo push server and a fake Web Push service in `watered-pushes.test.ts`. Android may still drop a data push, and then the Reminder stays up. A browser must show every push it gets, so its watered push isn't silent: `claim_watered_pushes` includes a Member's web devices only when that Member was sent a Reminder for that Plant on their current day (`reminders_sent`), and the push carries the Plant's Name and the waterer's display name. The service worker replaces that Plant's Reminder with "Watered by {name}", and a digest with one listing the Plants still due (the same logic as `watered-push.ts`), or "All watered".

Push doesn't work in Expo Go. It needs a development build (`expo-dev-client`, built with EAS) with an EAS project id (`eas init`, which sets `extra.eas.projectId`) and FCM V1 credentials uploaded with `eas credentials`. `pnpm install:android` sets all of that up (see "Install on Android").

## Species list (Pl@ntNet)

Typing a Plant's Species autocompletes from a copy of Pl@ntNet's species list in the `species` table. The `refresh-species` Edge Function loads it, replacing the previous copy, and keeps the old copy if Pl@ntNet fails part-way. Until it has run, there are no suggestions. Pl@ntNet takes its API key in the query string, so the key lives only in the function's `PLANTNET_API_KEY` secret, never in the app. Get a key at https://my.plantnet.org (free tier). The app shows the "Powered by Pl@ntNet" credit under the Species suggestions, the Identification candidates and their See more sheet, and the Species check, as Pl@ntNet's terms require.

Locally, put the key in `supabase/functions/.env` (not committed), restart Supabase, then run the function with the local service role key:

```sh
echo 'PLANTNET_API_KEY=your-key' >> supabase/functions/.env
pnpm db:stop && pnpm db:start
pnpm exec supabase status -o env | grep SERVICE_ROLE_KEY
curl -X POST http://127.0.0.1:54321/functions/v1/refresh-species -H "Authorization: Bearer <SERVICE_ROLE_KEY>"
# {"species":12345}
```

`PLANTNET_API_URL` in the same file points the function at another address, such as a fake Pl@ntNet (from the edge runtime, the host is `host.docker.internal`).

On the hosted project, set the secret, deploy, and run it with the project's service role or secret key:

```sh
pnpm exec supabase secrets set PLANTNET_API_KEY=your-key
pnpm exec supabase functions deploy refresh-species --use-api
curl -X POST https://<project-ref>.supabase.co/functions/v1/refresh-species -H "Authorization: Bearer <service-role-key>"
```

A pg_cron job (`refresh-species`) runs it for you: every hour it checks whether the list is empty or older than 30 days, and only then calls the function, with the same Vault secrets as `send-reminders` (see "Reminders"). So the hosted project loads its list within an hour of those secrets being set, and refreshes it monthly. To load it straight away, run the function by hand as above.

It answers `200 {species}` with the list's size, `403` without the service key, `502 {error: 'plantnet_failed', status}` when Pl@ntNet refuses or fails, and `503 {error: 'not_configured'}` without `PLANTNET_API_KEY`.

## Identification (Pl@ntNet)

Adding a Plant with a photo sends the photo to the `identify` Edge Function, which asks Pl@ntNet with the same `PLANTNET_API_KEY` secret (and `PLANTNET_API_URL`, if set) and returns the top 3 candidate Species. Only Members of a Household may call it. The app calls it through `identifyPlant` in `src/data/identification.ts`; replacing a Plant's photo (the Species check) uses the same call, and so does **Identify its Species** on a Plant saved with a photo but no Species (from its page or edit screen), which identifies the stored photo. When Identification or the Species check can't run (offline, or Pl@ntNet failing), the app says so without holding up saving. Each identification counts against Pl@ntNet's free 500 a day. Deploy it with `pnpm exec supabase functions deploy identify --use-api`.

POST the photo's bytes with `content-type: image/jpeg` or `image/png` and the Member's access token. It answers `200 {candidates}`, `400 photo_invalid`, `401 not_signed_in`, `403 not_a_member`, `502 {error: 'plantnet_failed', status}` (status `0` when unreachable, `429` over the daily limit) and `503 not_configured`.

## Care suggestions (Perenual and Wikipedia)

When a Member picks a Species in the Plant form, the app asks the `care-suggestion` Edge Function for a Care suggestion: a summer Watering interval from Perenual's watering benchmark (the middle of its range, e.g. "5-7" days gives 6), a winter one twice as long, and a description from Wikipedia's page summary, shown with its CC BY-SA credit. Fields still empty (the Watering intervals, which a new Plant starts without, when both are) are filled in; anything else changes only when the Member taps **Use suggestion**, and **Ignore** puts back what was filled in. A Plant whose description is a suggested one records the Wikipedia page in `plants.description_source_url` and shows the credit with it; editing the description away from that text clears it.

Perenual and Wikipedia are asked about each Species once and the Care suggestion cached in the `care_suggestions` table, so Perenual's free tier (100 requests a day, care details only for its first 3,000 species) is enough. "No suggestion" is cached too and asked about again after 30 days. A Care suggestion made while Perenual or Wikipedia failed is not cached.

Perenual takes its API key in the query string, so it lives only in the function's `PERENUAL_API_KEY` secret. Get a key at https://perenual.com/docs/api (free tier). Locally:

```sh
echo 'PERENUAL_API_KEY=your-key' >> supabase/functions/.env
pnpm db:stop && pnpm db:start
```

On the hosted project:

```sh
pnpm exec supabase secrets set PERENUAL_API_KEY=your-key
pnpm exec supabase functions deploy care-suggestion --use-api
```

`PERENUAL_API_URL` and `WIKIPEDIA_API_URL` point the function at other addresses, such as fakes. It answers `200 {suggestion}` (null when none is available), `400 {error: 'species_invalid'}`, `401` when not signed in, `502 {error: 'suggestion_failed'}` when a service failed and nothing was found, and `503 {error: 'not_configured'}` without `PERENUAL_API_KEY`.

## Deploying the backend

When `pnpm check:all` passes on `main`, the `deploy-supabase` job in `.github/workflows/check.yml` applies that commit's new migrations to the hosted project (`supabase db push`) and redeploys every Edge Function, before `deploy-web` deploys the website. Like the website, only the run for the tip of `main` deploys, and runs never overlap. Migrations must therefore keep working with the website still live from the previous commit, which is the case when they add rather than remove.

The job reads the repo variable `SUPABASE_PROJECT_REF` and the repo secret `SUPABASE_ACCESS_TOKEN`, a Supabase personal access token (https://supabase.com/dashboard/account/tokens) of an account with access to the project. If either is missing it fails, and the website isn't deployed either. The CLI signs in to the database with a temporary login role through the token, so no database password is stored.

Auth settings and email templates from `supabase/config.toml` aren't pushed by CI, because `supabase config push` asks to confirm each change: run `pnpm deploy:supabase` after changing them. Function secrets are set by hand as before.

## Website on Netlify

The website is live at https://zalivalko.netlify.app, on Netlify's free plan. Only `main` is deployed, and only the commit CI checked. There are no preview sites for branches or pull requests.

How a deploy waits for CI:

- Netlify never builds: the site's builds are stopped, so no push, branch or pull request starts one.
- When `pnpm check:all` passes on `main`, the `deploy-web` job in `.github/workflows/check.yml` checks out that same commit, runs `pnpm build:web` with the production build variables, and uploads `dist/` with `netlify deploy --prod --no-build --dir dist`. The Netlify CLI is pinned to an exact version (`pnpm --package=netlify-cli@<version> dlx netlify`). The deploy's message is `CI on main: <SHA>`, so the Deploys page names the commit that is live.
- A slower run for an older commit must not replace a newer deploy, so the job deploys only if its commit is still the tip of `main`. If `main` has moved on, the newer commit's run deploys it once that commit passes. Runs of the job never overlap.
- The job reads the repo secrets `NETLIFY_AUTH_TOKEN` (a Netlify personal access token) and `NETLIFY_SITE_ID`, and the repo variables `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `EXPO_PUBLIC_VAPID_PUBLIC_KEY` that the build bakes in (the same hosted project as the Android app). If any is missing, it fails, so a skipped deploy doesn't go unnoticed.

`netlify.toml` names `dist/` and sends every address to `index.html`, so a reload or a shared link opens the app on that screen; the CLI uploads those redirects with the files.

Run the wizard once, after `pnpm install:android` has set up the hosted Supabase project (it needs `gh auth login`):

```sh
pnpm setup:web
```

1. Create the Netlify site (or keep the one from an earlier setup) and name it `zalivalko`, so its address is https://zalivalko.netlify.app.
2. Stop Netlify's own builds, and delete any old build hook.
3. Store the site's ID as the GitHub secret `NETLIFY_SITE_ID`, and a new personal access token as `NETLIFY_AUTH_TOKEN`.
4. Store the Supabase URL and publishable key as GitHub variables.
5. Make the Web Push key pair (`pnpm vapid:keys`, once: re-runs keep it) and store the public key as the GitHub variable `EXPO_PUBLIC_VAPID_PUBLIC_KEY`.
6. Set the hosted Edge Functions' secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `ALLOWED_ORIGIN=https://zalivalko.netlify.app` (`supabase secrets set`).
7. Push the migrations and deploy the Edge Functions to the linked hosted project (`scripts/deploy-supabase.sh`, as `pnpm deploy:supabase`).
8. Run the check workflow on `main` (`gh workflow run check.yml --ref main`), which deploys it, then sign in on the live site.

Values are remembered in `.env.web.local` (not committed, mode 0600), the VAPID private key too, so a re-run never makes a new pair (that would stop every iPhone's Reminders until it turns them on again); the Netlify token goes only to GitHub. To redeploy `main` by hand, run the check workflow again from the Actions tab.

## Install on Android

Household Members install Zalivalko from an APK file built by EAS in the cloud (free plan: 15 Android builds a month), which talks to the hosted Supabase project. No Android SDK is needed. ADR 0001 and 0002 explain why.

Run the wizard once. It walks through every step that needs your accounts, in order, opening each page and running each command:

```sh
pnpm install:android
```

1. Create the hosted Supabase project, `supabase link` it, and deploy with `pnpm deploy:supabase` (migrations, auth settings with the sign-in code email, all Edge Functions).
2. Custom SMTP, so sign-in codes reach Members outside your Supabase organization.
3. `PLANTNET_API_KEY` and `PERENUAL_API_KEY` as function secrets.
4. The `functions_base_url` and `service_role_key` Vault secrets for the Reminder cron, then `refresh-species` once.
5. Expo account, `eas login`, `eas init` (commit the `extra.eas.projectId` it adds to `app.json`).
6. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as EAS environment variables (`preview` and `development`).
7. A Firebase project with the Android app `com.zalivalko.app`: `google-services.json` as the EAS file secret `GOOGLE_SERVICES_JSON`, and an FCM V1 service account key uploaded with `eas credentials`.
8. `pnpm build:android`, then open the build's link on each device and install it (allow "Install unknown apps" once).

Public values are remembered in `.env.android.local` (not committed, and not read by Expo); secret keys go straight to Supabase or EAS. `app.config.ts` adds `google-services.json` at build time and stops an EAS build that is missing the Supabase variables, or a preview build not pointing at `https://`. `eas.json` has the `development` (dev client) and `preview` (install file) profiles, both APKs.

Rebuild only after native changes (`app.json`, plugins, native packages). After a migration or Edge Function change, run `pnpm deploy:supabase` again.

### Manual walkthrough

On the Android tablet (landscape and portrait) and a phone, with the preview build:

- [ ] Sign in with an email code
- [ ] Create a Household on one device; join it with the invite code on the other
- [ ] Add Rooms; add Plants with a photo; pick a Species from Identification; a Care suggestion fills the Watering intervals
- [ ] Replace a Plant's photo (Species check)
- [ ] Offline, add a Plant with a photo; back online, Identify its Species from its page
- [ ] Tap Watered; it appears on the other device without reloading; offline taps sync when back online
- [ ] Set the Reminder time a few minutes ahead; the Reminder arrives
- [ ] With the app closed, Watered and Tomorrow on a Reminder work; Mute a Plant and pause Reminders
- [ ] Layouts look right on the tablet in both orientations and on the phone
