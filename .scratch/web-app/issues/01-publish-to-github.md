# 01: Publish the code to GitHub

**What to build:** The code is on GitHub as the public repo `Rudman5/zalivalko`, backed up, with the CI checks running on every push and pull request. No commit shows the developer's personal email.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Before anything is pushed, every commit on every branch has author and committer `Andraž Rudman <65615377+Rudman5@users.noreply.github.com>`; the repo's local git config uses that address from now on
- [x] All files stay in the repo, the spec, tickets and docs included; no license file
- [x] The public repo `Rudman5/zalivalko` exists and `main` is pushed (other branches only if the developer asks)
- [x] A check over the pushed history finds no commit carrying the personal email
- [x] The existing CI workflow runs on GitHub and passes; anything it needs that only existed on the laptop is fixed or documented in the README
- [x] Every worktree and branch on the laptop still works after the rewrite (they point at rewritten commits, or are noted as stale)

## Comments

- 2026-12-02: History rewritten on all four local branches (backups as `backup-before-rewrite/*` tags and a bundle in the session scratchpad). Public repo https://github.com/Rudman5/zalivalko created with `main` only. GitHub's API shows all 128 commits with the noreply address. First CI run passed (run 46917242249); it warns that `actions/checkout@v4`, `setup-node@v4` and `pnpm/action-setup@v4` target the deprecated Node 20.
