# 11: Watered and Tomorrow buttons on Reminders

**What to build:** Each per-Plant Reminder has two buttons. **Watered** records a Watering for that Member without opening the app, going through the offline queue. **Tomorrow** snoozes the Reminder for that Member only, until their Reminder time tomorrow; other Members still get theirs today.

**Blocked by:** 09 (Offline Waterings and live updates), 10 (Daily per-Plant Reminders)

**Status:** ready-for-agent

- [ ] Tapping Watered on the notification records the Watering without bringing the app to the foreground, including when offline (sent later)
- [ ] Tapping Tomorrow records a snooze for that Member and Plant; the Reminder plan skips it until the next day's Reminder time (unit tests)
- [ ] Other Members' Reminders are unaffected by a snooze
- [ ] Verified manually on an Android phone with the app closed
