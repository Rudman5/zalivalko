# 13: Digest Reminder style

**What to build:** In Settings each Member chooses their Reminder style: one Reminder per due Plant (default) or a single daily digest ("3 plants need water: Monstera, Fern, Basil"). The digest has a **Watered all** button that records a Watering for every Plant in it. Tapping the digest opens "Needs water".

**Blocked by:** 11 (Watered and Tomorrow buttons on Reminders)

**Status:** ready-for-agent

- [ ] Reminder style setting per Member, defaulting to per-Plant
- [ ] The Reminder plan produces one digest per Member when the style is digest (unit tests)
- [ ] Watered all records a Watering for each Plant listed, through the offline queue
- [ ] Tapping the digest opens "Needs water"
- [ ] Verified manually on an Android phone
