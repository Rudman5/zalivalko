# 08: Reminders reach web devices

**What to build:** A Member's browser can be registered as a device, and the Reminder job sends that Member's per-Plant Reminders and digest to it through standard Web Push, alongside their Android devices. Proven end to end by integration tests against a fake Web Push service; no app UI yet.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Devices gain the `web` platform: the subscription endpoint as the device's identity, plus its `p256dh` and `auth` keys; the endpoint length limit fits browser endpoints
- [ ] An RPC registers a web subscription with `register_device`'s rules: must be in a Household; the same endpoint moves to whoever registers it; leaving the Household removes it
- [ ] A Web Push sender (VAPID per RFC 8292, aes128gcm per RFC 8291) in the Edge Functions' shared code, using only Web Crypto and `fetch`, runs in Deno and in Node tests
- [ ] The Reminder job reads each device's platform and keys, sends Expo devices through Expo and web devices through Web Push, and counts a Reminder reached if any device got it; claims and retries are unchanged
- [ ] A 404 or 410 from a push service forgets that device; an unreachable push service releases the claim for the next run
- [ ] The payload is JSON with title, body and the same `data` as the native Reminders
- [ ] Integration tests with a fake Web Push service that checks the VAPID authorisation and decrypts like a browser: web device gets per-Plant Reminders and the digest; a Member with Android and web devices gets both; Mutes, pause and Reminder style hold; gone subscriptions are forgotten; device registration, moving and isolation between Members
- [ ] The VAPID keys are read from function secrets; local development and tests use a generated test key pair
