# Implementer brief

House rules for an agent building one ticket from `.scratch/<feature>/issues/`. Read the ticket, its spec (`.scratch/<feature>/spec.md`), `GLOSSARY.md` and `CODING_STANDARDS.md` first.

## Steps

1. **Base.** Your worktree must start at the tip of the integration branch you were given (e.g. `integration/zalivalko-v1`). If it doesn't, `git reset --hard <integration branch>`. Then `pnpm install` (it also turns on the pre-commit hook).
2. **Slot.** When given a slot number, claim it before starting Supabase: `pnpm db:slot <n>`. Without one, ask rather than share project `zalivalko` with another agent.
3. **Build test-first.** Call the `mattpocock-skills:tdd` skill and write tests at the spec's seams: Watering rules unit tests beside the rules, integration tests in `tests/integration/` signed in as Members. Platform gotchas are in `docs/notes/README.md`.
4. **Migrations.** Schema changes go in a new migration (`pnpm exec supabase migration new <name>`), dated after every committed one. Committed migrations stay as they are. Run `pnpm db:reset && pnpm db:types` after adding one and commit the regenerated types.
5. **Commit small.** One behaviour per commit, each message ending with the `Co-Authored-By` trailer you were given. The hook runs `pnpm check`; fix what it reports, including the house rules' findings.
6. **Done means green:** `pnpm check` and `pnpm test` pass, and the Android bundle builds: `pnpm exec expo export --platform android --output-dir "$(mktemp -d)"`.
7. **Merge the integration tip** into your branch, resolve conflicts, and re-run step 6.
8. **Clean up:** `pnpm db:stop`, then `pnpm db:slot off` if you claimed a slot.

The coordinator owns each ticket's `Status:` line; leave it as it is.

## Report

Under 200 words:
- Branch and final commit.
- What was built, mapped to the ticket's acceptance criteria; any criterion not met, and why.
- Tests added (files), and the result of `pnpm check`, `pnpm test` and the Android export.
- Decisions the ticket or spec left open, and anything to check by hand on a device.
