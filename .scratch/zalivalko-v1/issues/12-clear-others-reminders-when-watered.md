# 12: Clear others' Reminders when watered

**What to build:** When any Member records a Watering for a Plant (from the app or from a notification), the Reminder for that Plant disappears from every other Member's device.

**Blocked by:** 11 (Watered and Tomorrow buttons on Reminders)

**Status:** ready-for-agent

- [ ] Recording a Watering triggers a silent push to the other Members' devices
- [ ] On receiving it, the device dismisses the displayed Reminder for that Plant
- [ ] Push is faked in automated tests; verified manually with two Android devices
