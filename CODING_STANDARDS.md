# Coding standards

Judgement calls for review. The mechanical rules (glossary words, pure Watering rules, migrations, Edge Function logging and body reads) are enforced by `scripts/check-rules.mjs`; this file holds only what a script can't decide.

## Security

- **Row-level security is the access boundary.** Every new table gets RLS policies scoped to the Household (`private.my_household_id()`) and an integration test showing a Member of another Household can neither read nor change its rows. Writes that must check rules go through a Postgres function called with `rpc`.
- **Realtime DELETE events aren't filtered by RLS**: every subscriber gets the deleted row's primary key. Treat Realtime events as a signal to reload, and keep anything but ids out of what a DELETE carries.
- **Guessable access secrets** (invite codes and the like) need enough entropy to resist guessing *and* a limit on wrong attempts per person, enforced in the database.
- **Outside services are called through the shared safe fetch** (`fetchJson` in `supabase/functions/_shared/outside-service.ts`), whose `OutsideServiceError` never carries the request URL. Keys that travel in a query string must never reach an error message, a log line or a response.
- **Push senders are the one exception** (`_shared/expo-push.ts`, `_shared/web-push.ts`). They call `fetch` directly, because push services answer 201 with an empty body that `fetchJson` can't read, and because the job needs the status itself (gone, unreachable or refused). A Web Push endpoint is a secret address: it never reaches a log line, an error message or a response. Log the status or the error's name only.
- **Untrusted request bodies are read through the bounded reader** (`readJson` / `readAtMost` in `_shared/read-at-most.ts`) with a limit sized to the largest legitimate body.
- Secret and service keys live only in Edge Function secrets and Vault, never in the app or a migration.

## Design

- **Domain decisions live in the pure Watering rules** (`src/watering-rules/`). Screens and Edge Functions stay thin adapters: they load state, call the rules, and save or show the result.
- **Contracts shared by the app and Edge Functions live in one pure module** imported by both (as `src/notifications/payloads.ts` does for push payloads), never as two copies.
- Data access goes through functions in `src/data/` that take a client, so the app and the tests run the same code.

## Tests

- **Assert through the Member's own client**, so RLS is part of what is tested. `admin` is for seeding and cleanup. Assert through `admin` only when the rows are invisible to every Member (e.g. `reminders_sent`), and say so in a comment.
- Outside services are replaced by fakes in `tests/integration/`; tests never call the real ones.
