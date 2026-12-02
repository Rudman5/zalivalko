# 05: Offline Agenda

**What to build:** With no signal, a Member sees the last Agenda their device loaded, grouped against today's date, with a note that it may be out of date. Watering still works offline through the existing queue. When the signal returns the Agenda refreshes and the note goes. This is shared code, so Android gets it too.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] One small module saves a plain snapshot of the Agenda data (Plants with Room, last Watering and Watering intervals, plus Winter) after each successful load, per signed-in Member, in device storage
- [ ] When loading fails because the device is offline, the Agenda shows the snapshot with a "Showing the last known Agenda" note; queued Waterings apply on top
- [ ] Coming back online reloads the Agenda and removes the note
- [ ] Signing out or leaving the Household deletes the snapshot
- [ ] Unit tests: saving and reading back, another Member never gets the snapshot, grouping by the Watering rules on a later day, clearing on sign-out
- [ ] Other screens keep their usual offline error
