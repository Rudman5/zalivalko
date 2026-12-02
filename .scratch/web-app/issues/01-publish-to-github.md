# 01: Publish the code to GitHub

**What to build:** The code is on GitHub as the public repo `Rudman5/zalivalko`, backed up, with the CI checks running on every push and pull request. No commit shows the developer's personal email.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Before anything is pushed, every commit on every branch has author and committer `Andraž Rudman <65615377+Rudman5@users.noreply.github.com>`; the repo's local git config uses that address from now on
- [ ] All files stay in the repo, the spec, tickets and docs included; no license file
- [ ] The public repo `Rudman5/zalivalko` exists and `main` is pushed (other branches only if the developer asks)
- [ ] A check over the pushed history finds no commit carrying the personal email
- [ ] The existing CI workflow runs on GitHub and passes; anything it needs that only existed on the laptop is fixed or documented in the README
- [ ] Every worktree and branch on the laptop still works after the rewrite (they point at rewritten commits, or are noted as stale)
