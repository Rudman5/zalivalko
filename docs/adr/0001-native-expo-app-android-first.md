---
Status: superseded by ADR-0003
---

# Native Expo app for Android and iOS, Android first

Zalivalko is a React Native + Expo app built for both Android and iOS, and developed Android-first. Android installs are free. iOS is distributed to internal TestFlight testers, which requires the paid Apple Developer Program. We chose native over a free installable web app (PWA hosted on Netlify) because iOS web notifications can't have action buttons, and marking a Plant as watered straight from its Reminder, without opening the app, is a core requirement.
