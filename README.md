# Zalivalko

A mobile app that reminds a Household when each of its houseplants needs watering. Expo (SDK 58) + Expo Router app in TypeScript, with Supabase as the whole backend. See `GLOSSARY.md` for the domain language and `docs/adr/` for decisions.

## Requirements

Node 24, pnpm 9, Docker Desktop (running). On the phone: Expo Go (later tickets need a development build).

```sh
pnpm install
```

## Commands

| What | Command |
|---|---|
| Start Supabase, point the app at it, start Metro | `pnpm dev` |
| Start / stop local Supabase only | `pnpm db:start` / `pnpm db:stop` |
| Re-apply migrations and seed (wipes local data) | `pnpm db:reset` |
| Regenerate database types after a migration | `pnpm db:types` |
| Re-point the app at local Supabase | `pnpm env:local` |
| Typecheck | `pnpm typecheck` |
| All tests (starts Supabase if needed) | `pnpm test` |
| Watering rules unit tests only / watch | `pnpm test:unit` / `pnpm test:watch` |

### Running the app on Android

`pnpm dev`, then scan the QR code with Expo Go. The phone must be on the same Wi-Fi as this computer. `pnpm env:local` writes `.env.local` with the computer's LAN address, because `127.0.0.1` on the phone is the phone itself. For an Android emulator, run `SUPABASE_HOST=10.0.2.2 pnpm env:local` and restart Metro with `pnpm start --clear`.

### Reading sign-in codes

Locally, Supabase doesn't send real email. Every sign-in code lands in Mailpit at http://127.0.0.1:54324. Studio (the database UI) is at http://127.0.0.1:54323.

Changes to `supabase/config.toml` or `supabase/templates/`, and new Edge Functions in `supabase/functions/`, need `pnpm db:stop && pnpm db:start`.

## Layout

```
src/app/              Expo Router screens
src/strings.ts        every UI string (English only)
src/components/       shared UI
src/lib/supabase.ts   the app's Supabase client
src/data/             data access layer: typed queries and mutations, shared with the integration tests
src/watering-rules/   pure Watering rules, shared with Edge Functions (*.test.ts beside them)
supabase/             local Supabase config, migrations, email templates, Edge Functions
tests/integration/    tests against local Supabase, signed in as Members
```

`src/watering-rules/` must stay pure so Supabase Edge Functions (Deno) can import it: relative imports with explicit `.ts` extensions, no packages, no I/O.

## Tests

Two Vitest projects run in one `pnpm test`:

- **unit**: `src/**/*.test.ts`, the Watering rules. No device or network.
- **integration**: `tests/integration/**/*.test.ts`, against the running local Supabase. `tests/integration/helpers.ts` has `signInAsNewPerson()` (a client signed in with a real one-time code), `admin` (bypasses row-level security, for seeding only) and `resetData()` (call from `beforeEach`). Assert through the person's own client, never through `admin`. Each data access function in `src/data/` takes a client, so tests call the same functions the app does.

Every table is scoped to a Household by row-level security, using `private.my_household_id()` in its policies. Writes that must check rules (creating or joining a Household) go through Postgres functions called with `rpc`.

Leaving a Household goes through the `leave-household` Edge Function, because deleting the last Member's Household must also delete its photos, and SQL can't delete Storage objects. Plant photos live in the private `plant-photos` bucket under `<household_id>/`.

Screens, notifications and the camera are checked by hand on an Android phone and tablet.

## Reminders

Every 5 minutes pg_cron calls the `send-reminders` Edge Function (URL and shared secret from Vault, set locally by `supabase/seed.sql`). It asks the Watering rules' Reminder plan what is due for each Member at their Reminder time, in their device's time zone, sends it through Expo push to their registered `devices`, and records it in `reminders_sent` so it isn't sent twice that day. Debug with `select * from net._http_response order by id desc limit 5;`.

Locally, `supabase/functions/.env` points `EXPO_PUSH_URL` at the fake push server the integration tests start on port 48100. To get real Reminders on a phone from local Supabase, delete that line and restart Supabase.

Push doesn't work in Expo Go. It needs a development build (`expo-dev-client`, built with EAS) with an EAS project id (`eas init`) and FCM V1 credentials uploaded with `eas credentials`. Hosted, set the function's `CRON_SECRET` with `supabase secrets set`, and the Vault secrets `functions_base_url` and `cron_secret` in the SQL editor.
