# 07: Netlify deploys main

**What to build:** Every push to `main` that passes CI goes live at `zalivalko.netlify.app`, with no preview sites for branches or pull requests. Any address on the site opens the app.

**Blocked by:** 01 (Publish the code to GitHub), 02 (The app runs in a browser)

**Status:** done

- [x] Netlify configuration in the repo: the web build command, its output folder, the pnpm and Node versions CI uses, and a rule sending every path to the app
- [x] Only `main` deploys; branch and pull request previews are off
- [x] Production deploys wait for CI to pass (Netlify builds after the CI workflow, or CI triggers a build hook: whichever is simpler on the free plan), written down in the README
- [x] A wizard step walks the developer through creating the Netlify site from the repo, naming it `zalivalko`, and setting the build environment (Supabase URL, publishable key; the web push public key is added in 12)
- [ ] The live site loads and signing in against the hosted Supabase project works

## Comments

- 2026-12-03: Built; the live-site criterion waits for the developer to run `pnpm setup:web` (ticket 12).
