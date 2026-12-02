---
Status: accepted
---

# Android native app; iPhone uses the web app from the Home Screen

Zalivalko stays a native Expo app on Android, and iPhone users get the same app as a website added to the Home Screen, so nobody pays for the Apple Developer Program. The iPhone gives up the Watered and Tomorrow buttons on Reminders, because iOS web notifications can't have actions: tapping a Reminder opens that Plant (or the Agenda, for a digest), and one more tap waters it. Reminders reach iPhones through standard web push (iOS 16.4 or later, opened from the Home Screen), and every device of a Member gets them. Netlify hosts the website as static files built from the same code, deploying only `main`; Supabase is still the whole backend (ADR 0002).

## Consequences

- On iPhone, Safari and the Home Screen app keep separate sign-ins, so Safari on an iPhone shows only an "Add to Home Screen" guide and sign-in happens inside the Home Screen app.
- iOS only asks for notification permission after a tap, so Reminders are turned on from a card on the Agenda or from Settings.
- A desktop browser can use the website, but gets no Reminders.
