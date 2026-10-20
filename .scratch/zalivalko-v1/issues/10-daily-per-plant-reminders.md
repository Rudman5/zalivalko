# 10: Daily per-Plant Reminders

**What to build:** The app asks for notification permission at a sensible moment and registers the device for push. Each Member sets their Reminder time in Settings (default 19:00). A scheduled server job sends each Member one Reminder per due Plant at their Reminder time, repeating every day while the Plant stays unwatered, and never sending the same Reminder twice in a day. Tapping a Reminder opens that Plant.

**Blocked by:** 07 (Mark Plants watered)

**Status:** ready-for-agent

- [ ] Devices register their push token against the Member; notification permission is requested with an explanation
- [ ] Settings edits the Member's Reminder time (default 19:00, device time zone)
- [ ] The Watering rules module's Reminder plan returns, for a given instant, which Reminders each Member should get; unit tests cover Reminder time, due vs not due, daily repetition while overdue, and no duplicate within a day
- [ ] The scheduled server job uses the Reminder plan and sends via Expo push; push is faked in tests
- [ ] Tapping a Reminder opens the Plant page
- [ ] Verified manually on an Android phone
