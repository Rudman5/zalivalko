## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Implementing tickets

An agent building a ticket follows `docs/agents/implementer.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Development

Commands, layout and the test harness are in `README.md`. In short: `pnpm dev` runs the app against local Supabase, `pnpm test` runs all tests, `pnpm typecheck` checks types. Sign-in codes appear in Mailpit at http://127.0.0.1:54324.

- Add Expo and native packages with `pnpm exec expo install <pkg>`, never a bare `pnpm add`, so versions match SDK 58. Expo APIs change every SDK: check https://docs.expo.dev/versions/v58.0.0/ rather than memory.
- Keep `src/watering-rules/` pure (relative `.ts` imports, no packages, no I/O); Edge Functions import it.
- Put UI strings in `src/strings.ts`. Use `GLOSSARY.md` terms in code and tests.
- Write tests at the spec's seams: Watering rules unit tests, and integration tests in `tests/integration/` signed in as Members.
- Stop local Supabase (`pnpm db:stop`) when you finish.
- Platform gotchas (Supabase, Expo notifications, Storage, Realtime, Android builds): read `docs/notes/README.md` before working with one of them.
