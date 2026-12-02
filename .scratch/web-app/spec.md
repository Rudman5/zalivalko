# Spec: Zalivalko on the web, for iPhone

Status: ready-for-agent

## Problem Statement

Zalivalko is a native Android app. Our Household also has iPhones, and putting a native app on an iPhone needs the paid Apple Developer Program, which we won't buy for a houseplant app. So iPhone Members can't see the Agenda, record a Watering or get Reminders. The code also lives only on one laptop: no backup, and the CI checks have never run.

## Solution

The same app also runs as a website, hosted free on Netlify at `zalivalko.netlify.app`. An iPhone Member opens it in Safari once, adds it to the Home Screen, and from then on it opens full-screen with its own icon, like an app (ADR 0003). It gets real push Reminders (iOS 16.4 or later). iPhone notifications can't have buttons, so tapping a Reminder opens that Plant, and one tap on **Watered** records it. A digest opens the Agenda with **Watered all**. The web app opens with no signal, shows the last known Agenda and saves Waterings to send later. Android keeps the native app with notification buttons, and also gains the offline Agenda.

The code moves to a public GitHub repo. Every push to `main` runs the checks and, if they pass, Netlify deploys the website.

## User Stories

### Installing on iPhone

1. As an iPhone Member opening the website in Safari, I want to see a short guide to adding Zalivalko to my Home Screen (Share, then Add to Home Screen), so that I install it the way that works.
2. As an iPhone Member in Safari, I want the guide instead of the sign-in screen, so that I don't sign in to a copy that will never get Reminders and lose that sign-in when I add it to the Home Screen.
3. As an iPhone Member, I want Zalivalko on my Home Screen to have its own name and icon, so that it looks like my other apps.
4. As an iPhone Member, I want it to open full-screen without Safari's address bar, so that it feels like an app.
5. As an iPhone Member, I want the status bar area and the Home indicator area respected, so that nothing hides under the notch or the bottom bar.
6. As an iPhone Member, I want to sign in inside the Home Screen app with my email and a one-time code, the same as on Android, so that nothing new needs learning.
7. As an iPhone Member, I want to stay signed in after closing the app, so that I don't type a code every day.
8. As a Member on a laptop or Android browser, I want to sign in normally without an install guide, so that I can use the website directly.

### Reminders on iPhone

9. As an iPhone Member, I want a **Turn on Reminders** card on the Agenda, so that I can allow notifications with one tap (iOS only asks after a tap).
10. As an iPhone Member who doesn't want Reminders yet, I want to dismiss that card, so that it stops taking space.
11. As an iPhone Member, I want to turn Reminders on later from Settings, so that dismissing the card isn't final.
12. As an iPhone Member who said no to the system prompt, I want Settings to tell me how to allow notifications for Zalivalko in the iPhone's Settings, so that I'm not stuck.
13. As an iPhone Member on iOS older than 16.4, I want to be told that Reminders need an iOS update, so that I know why I don't get any while the rest of the app works.
14. As an iPhone Member, I want a Reminder at my chosen time for each due Plant, so that I water on time without opening the app.
15. As an iPhone Member who chose the digest, I want one Reminder a day listing every due Plant, so that I'm not flooded.
16. As an iPhone Member, I want tapping a Reminder to open that Plant, so that one more tap on **Watered** records it.
17. As an iPhone Member, I want tapping a digest to open the Agenda, where **Watered all** is right at the top, so that I can water everything with one tap.
18. As an iPhone Member, I want tapping a Reminder while the app is already open to switch to that Plant, so that it works the same whether the app was open or closed.
19. As an iPhone Member, I want my Mutes, pause, Reminder time and Reminder style to apply on my iPhone too, so that my choices hold everywhere.
20. As a Member with an Android tablet and an iPhone, I want my Reminders on both, so that I see them wherever I am.
21. As a Member, I want watering a Plant on any device to clear its Reminder on my other devices, so that I'm not reminded about a Plant that's done.
22. As an iPhone Member, when another Member waters a Plant I had a Reminder for, I want that Reminder replaced by a short note saying who watered it, so that I know it's done (an iPhone can't remove it silently).
23. As an iPhone Member, when another Member waters some of my digest's Plants, I want the digest updated to the Plants still due, so that it stays accurate.
24. As an iPhone Member with no Reminder up for a Plant, I want no notification at all when someone else waters it, so that I'm not disturbed for nothing.
25. As a Member who removed the app from the Home Screen, I want the Reminders to stop going to that iPhone, so that nothing is sent into the void.
26. As a Member who signs out on an iPhone, I want that iPhone to stop getting my Reminders, so that the next person doesn't see them.
27. As a Member signing in on an iPhone that someone else used, I want the Reminders on it to become mine, so that each phone serves the person using it.

### Using the app in a browser

28. As an iPhone Member, I want every screen of the app (Agenda, Rooms, Plants, Settings, Household) to work on the website, so that I can do everything an Android Member can.
29. As an iPhone Member, I want to take a photo of a Plant with the camera, or choose one from my photos, so that Plants get pictures and Identification works.
30. As an iPhone Member, I want Identification, Species search and Care suggestions to work on the website, so that adding a Plant is as easy as on Android.
31. As an iPhone Member, I want confirmations (deleting a Plant or Room, leaving the Household, removing a Member) to appear as proper dialogs, so that nothing destructive happens without asking and nothing silently fails.
32. As an iPhone Member, I want to see other Members' Waterings appear live, so that the Agenda is up to date.
33. As a Member, I want reloading the website on any screen to reopen that screen, so that a refresh doesn't throw me back to the Agenda.
34. As a Member, I want to open a Plant's address directly, so that a tap on a Reminder lands on the right screen even when the app was closed.
35. As a Member on a laptop, I want the website to use the wide layout already made for tablets, so that it's comfortable on a big screen.
36. As a Member on a laptop, I want no Reminder card or Reminder switch, so that I'm not offered something that won't work there.

### Offline

37. As an iPhone Member with no signal, I want the Home Screen app to still open, so that a bad connection on the balcony doesn't leave me with an error page.
38. As a Member with no signal, on iPhone or Android, I want to see the last Agenda my device loaded, so that I know what to water.
39. As a Member seeing an offline Agenda, I want a note that it might be out of date, so that I don't trust it blindly.
40. As a Member with no signal, I want **Watered** to save the Watering on my device and send it when I'm back online, so that nothing is lost (as Android already does).
41. As a Member whose device comes back online, I want the Agenda to refresh by itself, so that the note disappears and I see the truth.
42. As a Member signing out, I want the saved Agenda removed from the device, so that the next person doesn't see our Plants.

### Updates and the code

43. As the Household's developer, I want the code in a public GitHub repo under my account, so that it's backed up and visible.
44. As the developer, I want commits to show my GitHub private address instead of my personal email, so that my email isn't published.
45. As the developer, I want the checks to run on every push and pull request, so that a broken change is caught.
46. As the developer, I want every push to `main` that passes the checks to go live on the website automatically, so that iPhone Members get fixes without doing anything.
47. As the developer, I want no preview sites for branches, so that nothing half-built ever talks to our real Plants.
48. As an iPhone Member, I want the app to pick up a new version by itself the next time I open it, so that I never have to reinstall.
49. As the developer, I want a wizard to walk me through the steps only I can do (Netlify account and site, the web push keys, the Supabase secrets), so that setup takes minutes.
50. As the developer, I want a change that breaks the website to fail the checks, so that I don't learn about it from an iPhone.

## Implementation Decisions

### Platforms (ADR 0003)

- Android stays the native app. iPhone uses the website from the Home Screen. Laptops can use the website without Reminders. iOS native and TestFlight are dropped. The website and the Android app are built from the same code, with platform-specific files only where an API differs.
- Supabase stays the whole backend (ADR 0002). Netlify only serves the website's static files.

### The website

- The web build is the single-page export of the Expo app. Netlify serves it with a rule that sends every path to the app, which fixes reloads and lets a Reminder tap open a Plant's address. Netlify builds with the same pnpm and Node versions as CI. The Supabase URL, the publishable key and the web push public key come from Netlify's build environment.
- The website gets a web app manifest (name "Zalivalko", icons from the existing app icon, standalone display, theme colours from the app's theme) and the Apple meta tags and Home Screen icon that iOS reads. It respects the safe-area insets.
- **What this browser gets** is a new pure function. It takes what the browser reports (is it an iPhone or iPad, is it opened from the Home Screen, does it support web push) and returns one of: the install guide, normal use with Reminders, normal use with "Reminders need iOS 16.4 or later", or normal use without Reminders (desktop and other browsers). The root layout shows the install guide instead of the sign-in flow when the function says so. Screens use its answer to show or hide the Reminder card and the Reminder settings. iPadOS Safari, which reports itself as a Mac, counts as an iPhone or iPad when it has touch.
- Native modules with no web version get web counterparts behind the same interface: notifications and the notification-action background task, device info, the local file handling used before photo uploads, and anything else the web build breaks on. Waterings, Realtime and Storage go through the same Supabase client on both platforms. On web the session and the offline Watering queue use the browser's storage through the existing storage adapter.
- React Native's `Alert` shows nothing on web. Every confirmation and error alert goes through one app-level dialog interface, with the native `Alert` behind it on Android and an in-app modal dialog on web, with the same buttons, destructive styling and cancel.
- On web, photos come from the browser's image picker (on iPhone it offers Take Photo and the photo library), are resized and compressed as on Android, and are uploaded from a Blob. Identification and Care suggestions call the same Edge Functions.
- Edge Functions the app calls directly answer CORS preflight requests and send CORS headers, so the website can reach them. Locally they allow any origin; deployed, they allow the website's origin, set as a function secret.
- Expo push tokens don't exist on web, so the web build never asks for one.
- The house rules' glossary check flags "home" (an _Avoid_ word for Agenda) and "user" (for Member). iOS's **Home Screen** and the browser APIs `userAgent` and `userVisibleOnly` are outside names, not domain words. They go into the check's list of outside API names, so the code says "Home Screen" without `glossary-ok` comments on every line. The Agenda is still never called "home".

### Web push

- Reminders and watered pushes reach browsers through standard Web Push: VAPID (RFC 8292) and the aes128gcm payload encryption (RFC 8291). The sender is plain TypeScript in the Edge Functions' shared code, using only Web Crypto and `fetch` with no packages, so the Edge Functions (Deno) and the integration tests (Node) run the same code, as with the Expo push sender. The VAPID key pair is generated once by the wizard. The private key is a Supabase function secret, and the public key goes into the website's build environment.
- **Devices:** the devices table gains the `web` platform. A web device is its push subscription: the endpoint (its identity, the same role as the Expo token) plus the subscription's `p256dh` and `auth` keys. The endpoint length limit is raised to fit browser endpoints. A new RPC registers a web subscription with the same rules as `register_device`: must be in a Household, and the device moves to whoever signs in on it. Signing out removes this device's row and unsubscribes the browser. Leaving the Household removes the Member's devices, as today.
- `reminder_job_state` and `claim_watered_pushes` return, for each device, its platform and, for web devices, the subscription keys. The jobs split the planned messages by platform: Expo devices through Expo as today, web devices through the Web Push sender. "Reached at least one device" counts both, so claims and retries keep working unchanged. A push service answering 404 or 410 means the subscription is gone, and that device is forgotten, the same as Expo's DeviceNotRegistered.
- **Web push payloads** are JSON with the title, the body and the same `data` as the native payloads (`ReminderData`, `DigestData`, `WateredData`). Reminders show at once. Every web push shows a notification, because iOS revokes subscriptions that receive pushes without one.
- **Watered pushes on web.** A watered push goes to a Member's web devices only when that Member was sent a Reminder (per-Plant or digest) for that Plant on the Member's current day, read from `reminders_sent`. It carries the Plant's Name and the waterer's display name. The website's background worker replaces the matching Reminder with "Watered by {name}". For a digest, it replaces the digest with one listing the Plants still due, or with "All watered" if none remain. Android's watered push stays silent, as today. The worker reuses the existing pure digest-update logic in `watered-push.ts`, through a device interface backed by the worker's notifications API.
- **The background worker** is a hand-written service worker served at the site root and registered by the app on web. It:
  - shows Reminders, with each Plant's id as the notification tag so a newer Reminder replaces an older one
  - applies watered pushes as above
  - on a tap, focuses an open window or opens one, at the address from the existing `reminderTapDestination` (the Plant for a Reminder, the Agenda for a digest), then closes the notification
  - caches the app's files so the Home Screen app opens offline, and updates the cache when a new version is deployed (new version on the next open, story 48)

  The worker's notification logic is plain TypeScript bundled into the worker file at build time.
- **Turning on Reminders on web:** the existing Reminder card and Settings switch call the browser's permission prompt from the tap, then subscribe with the VAPID public key and register the subscription. The existing "ask once" storage and the Settings explanation for a refused permission apply. On every start, a granted permission re-registers the current subscription, as the native app re-registers its token.

### Offline Agenda (shared by Android and web)

- The Agenda keeps the last successfully loaded Agenda data (the Plants with their Room, last Watering and Watering intervals, plus Winter) in device storage, per signed-in Member. When loading fails because the device is offline, the Agenda shows that copy with a "Showing the last known Agenda" note, still grouped by the Watering rules against today's date. Queued Waterings still apply on top, as they do now. When the connection returns, the Agenda reloads and the note goes. Signing out or leaving the Household deletes the copy.
- The copy is a plain serialisable snapshot owned by one small module with a "save after a successful load, read when offline, clear on sign-out" interface. Only the Agenda uses it. Other screens show their usual offline error.

### GitHub, CI and deploys

- Before the first push, the whole history is rewritten so every commit's author and committer is `Andraž Rudman <65615377+Rudman5@users.noreply.github.com>`, and the repo's local git config uses that address from then on. All files, including the spec, tickets and docs, stay in the repo. Then the public repo `Rudman5/zalivalko` is created with no license, and `main` is pushed. A check confirms that no commit in the pushed history carries the personal email.
- The existing CI workflow runs on pushes and pull requests and gains a web build step. `pnpm check:all` also builds the website, so a web-breaking change fails locally too.
- Netlify is linked to the GitHub repo and deploys only `main`, with branch and pull request previews turned off. The production deploy waits for CI: either Netlify builds only after the CI workflow passes, or CI triggers the deploy through a build hook. Whichever is simpler on Netlify's free plan is chosen and written down in the README.
- The setup wizard (an extension of the existing install wizard, or a sibling) covers: generating and storing the VAPID keys (the Supabase secret and the Netlify build variable), creating the Netlify site from the repo and naming it `zalivalko`, setting the build environment, setting the website origin as the Edge Functions' allowed origin, and deploying the updated Edge Functions and migrations to the hosted Supabase project.

## Testing Decisions

- A good test checks behaviour a Member or the system can see (what gets pushed to which device, what is recorded, where a tap leads, what a browser is offered), never how a module does it internally. Tests use GLOSSARY terms.
- **Reminder and watered push jobs** (integration, extending `send-reminders.test.ts` and `watered-pushes.test.ts`): a fake Web Push service runs next to the fake Expo push server. It decrypts each message with the subscription's private key, the way a browser would, and checks the VAPID authorisation. Tests cover:
  - a web device gets a Member's per-Plant Reminders and digest, with the right title, body and data
  - a Member with an Android device and a web device gets the Reminder on both
  - Mutes, pause and Reminder style hold for web devices
  - a 404/410 subscription is forgotten, while a push service that can't be reached releases the claim for the next run
  - a watered push goes to a web device only when that Member had a Reminder for that Plant today, and carries the waterer's name
  - Android watered pushes are unchanged
- **Devices** (integration, signed in as Members): a web subscription registers. Registering the same endpoint as another Member moves it. Someone with no Household is refused. Removing my device on sign-out works. Leaving the Household removes my web devices. A Member can't read another Member's devices.
- **What this browser gets** (unit): iPhone Safari not from the Home Screen gets the install guide. The iPhone Home Screen app with push support gets normal use with Reminders, and without push support (older iOS) gets the update note. An iPad reporting itself as a Mac, with touch, is treated as an iPad. Desktop Chrome or Safari gets normal use without Reminders. Android Chrome gets normal use without Reminders, since Android Members use the native app.
- **Where a tap leads and the digest update** (unit): the existing `reminder-actions.test.ts` and `watered-push.test.ts` already cover the pure logic the worker reuses. New cases cover the web watered-push wording ("Watered by {name}") and the digest replacement, through a fake device.
- **Offline Agenda** (unit): saving a snapshot, reading it back for the same Member only, grouping it by the Watering rules on a later day, and clearing it on sign-out.
- **Web build**: CI and `pnpm check:all` build the website, failing on any build error.
- **Manual checklist**, kept in the spec's tickets and run once on a real iPhone. Covers:
  - the install guide in Safari
  - Add to Home Screen, sign-in
  - turning on Reminders, receiving a Reminder and a digest
  - tap to open the Plant, Watered
  - another Member's Watering replacing the Reminder
  - offline open and offline Watering
  - taking a photo, Identification
  - a confirmation dialog
  - a new deploy picked up on the next open
- Prior art: `tests/integration/send-reminders.test.ts` (fake push server pattern), `tests/integration/watered-pushes.test.ts`, `src/notifications/*.test.ts` (fake device interfaces), `src/watering-queue/*.test.ts` (storage-backed module with an injected storage).

## Out of Scope

- An iOS native app, TestFlight and the Apple Developer Program.
- Buttons on iPhone notifications, and recording a Watering from the notification itself on iPhone.
- Reminders in desktop browsers or in Android browsers (Android Members use the native app).
- A custom domain (can be added to Netlify later without code changes).
- Branch and pull request preview sites.
- A license for the code.
- Offline copies of screens other than the Agenda, and offline editing of anything but Waterings.
- The full-screen modal idea ("like the day modal in month view"), which waits for clarification.
- Publishing to app stores (Google Play included). Android stays an APK install.

## Further Notes

- Decided in a grilling session on 2026-12-02. See ADR 0003, which supersedes ADR 0001.
- iOS only delivers web push to Home Screen apps on iOS 16.4 or later. In Safari itself there is no push, which is why Safari on iPhone shows only the install guide. Safari and the Home Screen app keep separate storage, so a sign-in in Safari doesn't carry over.
- iOS can stop delivering to a subscription that receives pushes without showing a notification. That's why web watered pushes only go to devices that have a Reminder to replace, and always show something.
- Watered pushes on Android stay silent. In the grilling, "watered" notifications on iPhone were described as "Ana watered Big monstera". That is what the replaced Reminder shows. There is no separate setting for it.
- The deep-link reload bug seen while taking screenshots ("reload lands on the Agenda") is fixed here by Netlify's catch-all rule and checked in the manual list. If it also happens in local web dev, the ticket fixes it there too.
- The web render already worked in a throwaway worktree with `react-native-web`, `@expo/metro-runtime` and a web shim for `useLastNotificationResponse`. Those become permanent here.
