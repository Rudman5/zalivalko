# 12: Go live and check on a real iPhone

**What to build:** The hosted Supabase project and the Netlify site have everything the web app needs, and the developer has checked the whole flow on a real iPhone.

**Blocked by:** 01–11

**Status:** ready-for-human

- [ ] A wizard generates the VAPID key pair and walks through storing the private key as a Supabase function secret and the public key as a Netlify build variable
- [ ] The wizard sets the website's origin as the Edge Functions' allowed origin and deploys the new migrations and Edge Functions to the hosted project
- [ ] Manual checklist on an iPhone (iOS 16.4 or later):
  - Safari shows only the install guide
  - Add to Home Screen; icon and name are right; opens full-screen
  - sign in with a one-time code
  - Turn on Reminders from the Agenda card
  - receive a per-Plant Reminder; tap opens the Plant; Watered records it
  - switch to the digest; receive it; tap opens the Agenda; Watered all
  - another Member waters a Plant you have a Reminder for; the Reminder changes to "Watered by …"
  - airplane mode: the app opens, shows the last known Agenda, Watered queues and sends after
  - take a photo; Identification works
  - a delete confirmation appears and cancel does nothing
  - deploy a change; it shows on the next open
  - reload on a Plant stays on that Plant
- [ ] The Android app still gets Reminders with buttons and the silent watered push
