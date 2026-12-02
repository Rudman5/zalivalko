# 10: Watered by someone else, on iPhone

**What to build:** When another Member waters a Plant an iPhone Member had a Reminder for today, the iPhone's Reminder is replaced by "Watered by {name}". A digest is replaced by one listing the Plants still due, or "All watered". An iPhone with no Reminder for that Plant today gets nothing. Android's watered push stays silent, as today.

**Blocked by:** 09 (Turning on and tapping Reminders on iPhone)

**Status:** ready-for-agent

- [ ] The watered push job sends to a Member's web devices only when that Member was sent a Reminder (per-Plant or digest) for that Plant on the Member's current day; the push carries the Plant's Name and the waterer's display name
- [ ] Android devices get the same silent watered push as before
- [ ] The service worker always shows a notification for a watered push: it replaces the matching Reminder, or updates the digest through the existing pure digest-update logic, via a device interface over the worker's notifications API
- [ ] Integration tests: web device with today's Reminder gets the push with the waterer's name; web device without one gets nothing; Android unchanged; gone subscriptions forgotten
- [ ] Unit tests for the web wording and the digest replacement through a fake device
