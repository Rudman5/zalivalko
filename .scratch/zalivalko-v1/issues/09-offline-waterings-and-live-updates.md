# 09: Offline Waterings and live updates

**What to build:** A Watered tap made without internet is saved on the device and sent when the connection returns, so it is never lost and never recorded twice. Changes made by other Members (new Plants, Waterings, edits) appear on screen without restarting the app.

**Blocked by:** 07 (Mark Plants watered)

**Status:** ready-for-agent

- [ ] Watered while offline updates the screen immediately and is sent once back online, surviving an app restart in between
- [ ] Each queued Watering has a client-generated id; sending the same one twice records one Watering (backend integration test)
- [ ] A Watering or Plant change made on one device appears on another device without a restart
- [ ] Responsive on phone and tablet
