# Web Push

The sender is `supabase/functions/_shared/web-push.ts`: VAPID (RFC 8292) and aes128gcm (RFC 8291), Web Crypto and `fetch` only. These points were checked in Node 24 by `tests/unit/web-push.test.ts` (RFC 8291 Appendix A vector) and the integration tests' fake push service. They have not been run against a real push service or in the Deno edge runtime yet.

## Crypto with Web Crypto only
- HKDF with one output block is the same as the RFC's HMAC steps, so `deriveBits({ name: 'HKDF', salt, info })` gives IKM, CEK and NONCE directly. Info strings end in `\0`; Web Crypto's HKDF adds the `0x01` counter itself.
- Importing a P-256 private key from its raw 32-byte `d` isn't possible with `raw`. Build a JWK from `d` plus `x` and `y` taken from the 65-byte public point (bytes 1–32 and 33–64).
- Web Crypto's ECDSA signature is already `r || s` (64 bytes), which is what JWS ES256 wants. No DER conversion is needed.
- TypeScript 6 types `crypto.subtle` arguments as `BufferSource` = `ArrayBufferView<ArrayBuffer>`. A plain `Uint8Array` parameter (`ArrayBufferLike`) doesn't fit. Type byte helpers as `Uint8Array<ArrayBuffer>`.
- One record holds at most 4096 − 16 (tag) − 1 (delimiter) bytes of plaintext. The 86-byte header is not part of the record size.

## Push services
- Success is any 2xx (201 Created in practice). 404 and 410 mean the subscription is gone: forget the device, like Expo's DeviceNotRegistered.
- The VAPID `aud` is the endpoint's origin. `exp` may be at most 24 hours out (12 hours is used). Apple wants a `sub` (`mailto:` or `https:`), and it defaults to the website.
- Keys: `VAPID_PUBLIC_KEY` is the base64url raw public point (what the browser's `applicationServerKey` takes), and `VAPID_PRIVATE_KEY` is base64url `d`. `generateVapidKeys()` makes a pair in that form.

- Every push must show a notification on iOS, or Safari revokes the subscription after a few silent ones. So the worker can't drop a watered push whose Reminder the Member has already dismissed: it can't tell "dismissed" from "never shown" once the notification is gone, and showing nothing isn't allowed. It shows "Watered by {name}" instead. Story 24 ("no notification at all") holds only where the database can decide: a browser whose Member had no Reminder for the Plant today gets no watered push (`claim_watered_pushes`). After a dismissed Reminder, "Watered by" still shows. This is deliberate; keep it.

## SSRF
- A Member chooses the endpoint the Reminder job posts to. `register_web_device` only accepts https endpoints with no port or credentials at the browsers' push services (`fcm.googleapis.com`, `web.push.apple.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`). The sender checks the same list again (`WEB_PUSH_HOSTS`) and skips any other endpoint without forgetting the device. Keep the two lists the same: `tests/unit/web-push.test.ts` fails when they differ.
- So tests can't register a local fake's URL. The fake pretends to be `https://fcm.googleapis.com`, and its injected `fetch` sends those requests to a local port and refuses anything else.

## Vitest in a nested worktree
- `tsconfig.json` excludes `supabase/functions`, so for those files Vite's oxc transform looked for a tsconfig further up. A worktree under `.claude/worktrees/` inside another checkout then found that checkout's tsconfig and failed with "Failed to load tsconfig 'expo/tsconfig.base.json'" (verified). Fixed by `supabase/functions/tsconfig.json`, which stops the search inside the repo; keep it.

## The service worker in Chrome (verified, ticket 09)
- Checked in headless Chrome over the DevTools protocol, against the web export and local Supabase: `Browser.grantPermissions` for `notifications`, then a real `pushManager.subscribe` returns an `fcm.googleapis.com` endpoint, which `register_web_device` accepts. `ServiceWorker.deliverPushMessage` fires the worker's `push` event; it is sometimes dropped while the worker is idle, so deliver until the notification shows.
- A notification shown with the same `tag` replaces the earlier one (`getNotifications()` lists only the newer).
- A tap can be simulated inside the worker with `self.dispatchEvent(new NotificationEvent('notificationclick', { notification }))`, using a notification from `registration.getNotifications()`. Without a real click there is no user activation, so `clients.openWindow` and `client.focus()` may be refused. That's why the worker posts the destination to the open window before focusing it.
- `Notification.requestPermission()` must be the first thing awaited after the tap: iOS only shows the prompt from a user gesture.

## Opening offline and new versions (verified, ticket 11)
- Checked in Playwright's Chromium against two web exports served by a Netlify-like static server, with a stub Supabase; "no signal" was both servers stopped. The worker installed, controlled the page and cached all 40 exported files; offline, `/` and `/plants/<id>` opened from the cached `/`, with the offline Agenda and its note; Watered queued and was sent once the servers were back. After switching the server to the second export, the next open loaded the new bundle (navigations go to the network first), and once the new worker activated only its cache was left. Offline again, the new build opened from the cache.
- The app page is cached as `/`, never `/index.html`: Netlify can redirect `/index.html` to `/`, and a page can't be opened from a redirected answer.
- A failed `cache.addAll` (one missing file) fails the install, so a half-saved version never takes over and the previous worker keeps serving.
