# 09: Turning on and tapping Reminders on iPhone

**What to build:** In the Home Screen app an iPhone Member taps **Turn on Reminders** on the Agenda card (or in Settings), allows notifications, and from then on gets Reminders. Tapping a Reminder opens that Plant; tapping a digest opens the Agenda with **Watered all** at the top, whether the app was closed or open. Signing out stops that iPhone's Reminders.

**Blocked by:** 06 (Installable on the iPhone Home Screen), 08 (Reminders reach web devices)

**Status:** ready-for-agent

- [ ] A hand-written service worker served at the site root and registered by the app on web shows each Reminder, tagged with its Plant's id so a newer one replaces an older one
- [ ] The worker's notification logic is plain TypeScript bundled into the worker at build time
- [ ] On a tap the worker focuses an open window or opens one at the address from `reminderTapDestination`, and closes the notification
- [ ] The Agenda card and the Settings switch ask for permission from the tap, subscribe with the VAPID public key and register the subscription; "Not now" and the refused-permission explanation work as on Android
- [ ] Where "what this browser gets" says Reminders need an iOS update, Settings says so instead of offering the switch
- [ ] Each start with permission granted re-registers the current subscription
- [ ] Signing out removes this device and unsubscribes the browser
- [ ] Verified in a desktop browser against local Supabase (Chrome supports the same Web Push); the iPhone check is in 12
