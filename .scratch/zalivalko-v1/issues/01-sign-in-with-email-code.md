# 01: Sign in with email code

**What to build:** The first end-to-end path through the whole stack. A person opens the Expo app (Android first), enters their email, receives a one-time code from Supabase Auth, enters it and lands on a "You're not in a Household yet" screen. They can sign out. This ticket also sets up the project: the Expo app, a local Supabase project, the shared Watering rules module (empty for now), and both test harnesses from the spec (unit tests for the Watering rules, and integration tests against local Supabase that sign in as a Member).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The Expo app runs on an Android device or emulator with one documented command
- [ ] Local Supabase starts with one documented command, and the app points at it
- [ ] Email one-time-code sign-in works end to end, and the session persists across app restarts
- [ ] A signed-in person with no Household sees the "not in a Household yet" screen; signing out returns to sign-in
- [ ] A unit test for the Watering rules module and an integration test that signs in against local Supabase both run in one test command
- [ ] UI strings live in one place (English only)
- [ ] Screens lay out responsively on phone and tablet widths
