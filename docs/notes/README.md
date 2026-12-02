# Platform notes

Gotchas found while building Zalivalko v1 (October 2026: Expo SDK 58, Supabase CLI 2.121, supabase-js 2.118) that no config or script shows. "Verified" means it was run locally; anything else says so. Commands and layout are in the root `README.md`; this is the why and the traps.

- [00-tooling.md](00-tooling.md): broken watchman, pnpm build scripts, TypeScript and Vitest config choices.
- [01-edge-functions.md](01-edge-functions.md): functions importing `src/`, type-checking, deploying, stale code.
- [02-testing.md](02-testing.md): integration tests against local Supabase: clients, cleanup, fakes.
- [03-auth-email-otp.md](03-auth-email-otp.md): 6-digit email code sign-in, templates, reaching local Supabase from a phone.
- [04-android.md](04-android.md): no Android SDK here; Expo Go limits, EAS builds, device debugging.
- [05-notifications.md](05-notifications.md): action buttons, headless tasks, data pushes, Expo push, pg_cron.
- [06-storage-photos.md](06-storage-photos.md): Household-scoped Storage policies, uploading from React Native, deleting.
- [07-realtime.md](07-realtime.md): postgres_changes with RLS, and where it leaks or misses.
- [08-web-push.md](08-web-push.md): VAPID and aes128gcm with Web Crypto only, push service answers, the endpoint allowlist, Vitest in nested worktrees.
