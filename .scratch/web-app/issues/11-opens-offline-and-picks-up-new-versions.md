# 11: Opens offline and picks up new versions

**What to build:** The Home Screen app opens with no signal, shows the offline Agenda, and saves Waterings to send later. After a new deploy, the app picks up the new version the next time it's opened, with no reinstalling.

**Blocked by:** 05 (Offline Agenda), 09 (Turning on and tapping Reminders on iPhone)

**Status:** ready-for-agent

- [ ] The service worker caches the app's files on install and serves them when offline; Supabase requests are never cached by the worker
- [ ] A new deploy replaces the cache, and the new version is used from the next open; an old cache never sticks around
- [ ] Offline in the browser: the app opens, the offline Agenda shows with its note, Watered queues and sends when back online
- [ ] Verified in a desktop browser with the network turned off, and across two builds deployed one after the other
