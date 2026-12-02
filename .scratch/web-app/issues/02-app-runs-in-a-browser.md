# 02: The app runs in a browser

**What to build:** A Member can use Zalivalko in a browser against local Supabase: sign in, create or join a Household, manage Rooms and Plants (without photos), water from the Agenda and see other Members' Waterings live, and change Settings. Reloading on any screen reopens that screen. A change that breaks the website fails the checks.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The web dependencies are installed with `expo install`; `pnpm dev` can open the web build
- [x] Native-only modules (notifications and the notification-action background task, device info, local file handling) have web counterparts behind the same interfaces, so nothing crashes on web; Reminder features are simply absent on web for now
- [x] The session and the offline Watering queue use the browser's storage through the existing storage adapter
- [x] Edge Functions the app calls directly answer CORS preflight and send CORS headers; the allowed origin is a function secret, any origin locally
- [x] Opening or reloading a Plant's address, Settings, Rooms or any other screen shows that screen, not the Agenda
- [x] `pnpm check:all` and the CI workflow build the website and fail on a build error
- [x] The house rules' glossary check treats "Home Screen", `userAgent` and `userVisibleOnly` as outside names
- [x] Android behaves exactly as before: existing tests pass unchanged
