# Spec: Zalivalko v1

Status: ready-for-agent

## Problem Statement

Our Household has houseplants spread across several Rooms, each needing water on its own rhythm, and that rhythm changes in Winter. Nobody reliably remembers when each Plant was last watered or by whom, so some Plants get watered twice and others get forgotten. We also often don't know what Species a Plant is or how often it should be watered. Existing apps either aren't shared across a Household, or make you open the app every time you water something.

## Solution

Zalivalko is a mobile app for Android and iOS, used on phones and tablets, that a whole Household shares. Members organise Plants by Room, each with a Name, an optional Species, a description, a photo and a summer and winter Watering interval. Every Member gets a Reminder at their chosen time when a Plant is due, and can tap **Watered** right on the notification without opening the app. Once one Member waters a Plant, everyone else's Reminder for it disappears and the Watering is recorded with who did it.

Taking a photo identifies the Species with Pl@ntNet. Typing a name autocompletes from Pl@ntNet's species list. Either way the app offers a Care suggestion (a description and Watering intervals) from Perenual and Wikipedia, which the Member can accept or edit. A later photo that looks like a different Species prompts the Member to correct it.

## User Stories

### Signing in and the Household

1. As a new user, I want to sign in with my email and a one-time code, so that I don't have to create or remember a password.
2. As a newly signed-in person with no Household, I want to choose between creating a Household and joining one, so that I can get started either way.
3. As a person creating a Household, I want to give it a name, so that it's recognisable.
4. As a Member, I want to see the Household's invite code in Settings, so that I can read it out to someone who should join.
5. As a person joining, I want to type an invite code, so that I become a Member of that Household.
6. As a person typing an invite code, I want a clear error when the code is wrong, so that I can retry.
7. As a Member, I want to see the list of Members in my Household, so that I know who shares the Plants.
8. As a Member, I want to leave the Household, so that I stop sharing its Plants and Reminders.
9. As the last Member leaving a Household, I want to be warned that the Household and all its Rooms, Plants, photos and history will be deleted, and to confirm, so that I don't destroy it by accident.
10. As the creator of the Household, I want to remove a Member, so that someone who no longer lives with us loses access.
11. As a Member who is not the creator, I want to be unable to remove other Members, so that nobody is pushed out by mistake.
12. As a Member, I want to only ever see my own Household's data, so that our plants, photos and history stay private.
13. As a Member, I want to belong to exactly one Household, so that every screen is about the plants I actually care for.
14. As a Member, I want to sign out, so that I can hand my device to someone else.

### Rooms

15. As a Member, I want to create a Room with a name, so that I can group Plants by where they live.
16. As a Member, I want to rename a Room, so that its name stays accurate.
17. As a Member, I want to delete an empty Room, so that the list stays tidy.
18. As a Member trying to delete a Room that still has Plants, I want to be blocked with a message saying how many Plants to move or delete first, so that Plants and their history are never deleted by accident.
19. As a Member, I want any Member to be able to manage Rooms, so that no single person is a bottleneck.

### Plants

20. As a Member, I want to add a Plant to a Room with a Name, so that the Household can track it.
21. As a Member adding a Plant, I want to take a photo of it with the camera, so that everyone recognises which Plant it is.
22. As a Member adding a Plant, I want to pick a photo from my gallery instead, so that I can use a photo I already have.
23. As a Member adding a Plant, I want to write a short description, so that care notes live with the Plant.
24. As a Member adding a Plant, I want to set a summer Watering interval and a winter Watering interval in days, so that Reminders match the season.
25. As a Member adding a Plant, I want to be asked "Last watered?" (default today), so that its first Due date is correct.
26. As a Member, I want to edit a Plant's Name, description, Species, Room and Watering intervals, so that I can fix or update details.
27. As a Member, I want to move a Plant to another Room, so that it follows the Plant when it is moved around the home.
28. As a Member, I want to replace a Plant's photo with a new one, so that the photo shows how it looks now.
29. As a Member, I want to delete a Plant after confirming, so that Plants we no longer have don't clutter the app.
30. As a Member, I want the camera permission to be asked only when I first take a photo, so that the request makes sense in context.

### Identification and Care suggestions

31. As a Member who has taken a photo of a new Plant, I want the app to identify its Species, so that I don't have to know it myself.
32. As a Member, I want to see the top 3 candidate Species with their confidence and reference photos, so that I can pick the right one.
33. As a Member, I want to choose "None of these", so that the Plant is saved without a Species when Identification is wrong.
34. As a Member typing a Plant's Species, I want autocomplete suggestions from Pl@ntNet's species list (scientific and common names), so that I enter a real Species.
35. As a Member who has chosen a Species, I want a Care suggestion (description, summer and winter Watering interval) to be offered, so that I don't have to research how often to water.
36. As a Member, I want to edit any Care suggestion before saving, so that I stay in control of my Plants' care.
37. As a Member, I want the app to work normally when no Care suggestion is available for a Species, so that I can fill in the details myself.
38. As a Member taking a new photo of an existing Plant, I want the app to identify it again and, if it confidently looks like a different Species, show "This looks like X (84%). Saved as Y." with **Change Species** and **Keep**, so that wrongly entered Plants get corrected.
39. As a Member who changes a Plant's Species, I want to be offered the new Species' Care suggestion rather than having my intervals overwritten silently, so that my adjustments are not lost.
40. As a Member, I want Identification to tolerate no internet with a clear message, so that I can still save the Plant and identify it later.
41. As a Member, I want to see the required "Powered by Pl@ntNet" and Wikipedia credits where their data appears, so that the sources are acknowledged.

### Watering

42. As a Member, I want to see each Plant's Due date, so that I know when it next needs water.
43. As a Member, I want the Due date to be the last Watering plus the Watering interval in force on the day of that Watering, so that it never jumps by itself when Winter starts or ends.
44. As a Member, I want to mark a Plant as watered from its Plant page at any time, even before it's due, so that early waterings count.
45. As a Member, I want each Watering to record who watered and when, so that the Household knows what happened.
46. As a Member, I want to see on a Plant its last Watering ("Watered by Ana, 2 days ago") and its recent Watering history, so that I can check before watering.
47. As a Member who tapped Watered by mistake, I want to undo the latest Watering, so that the Due date moves back to what it was.
48. As a Member with no internet, I want a Watered tap to be saved on my device and sent when I'm back online, so that the tap is never lost.
49. As a Member, I want to see Plants that are overdue with "overdue by N days", so that I can prioritise them.

### Winter

50. As a Member, I want to set the Household's Winter start and end dates (default 1 November to 28 February), so that winter intervals apply when our plants need less water.
51. As a Member, I want the winter Watering interval to be used for Waterings made during Winter, and the summer Watering interval otherwise, so that Reminders follow the season.

### Reminders

52. As a Member, I want to get a Reminder when a Plant is due, so that I don't forget it.
53. As a Member, I want to choose the time of day my Reminders arrive (default 19:00), so that they come when I'm home.
54. As a Member, I want to choose between one Reminder per due Plant and a single daily digest, so that a busy watering day doesn't flood my notifications if I prefer the digest.
55. As a Member using per-Plant Reminders, I want **Watered** and **Tomorrow** buttons on each Reminder, so that I can act without opening the app.
56. As a Member using the digest, I want a **Watered all** button that records a Watering for every Plant in it, so that I can clear the day in one tap.
57. As a Member tapping a Reminder's body, I want the app to open on that Plant (or on the Agenda for the digest), so that I can see details.
58. As a Member tapping **Tomorrow**, I want only my own Reminder for that Plant to be delayed until my Reminder time tomorrow, so that others are still reminded today.
59. As a Member, I want an unwatered Plant to be reminded again every day at my Reminder time until someone waters it, so that overdue Plants aren't forgotten.
60. As a Member, I want my Reminder for a Plant to disappear when another Member waters it, so that I don't water it twice.
61. As a Member, I want to Mute individual Plants, so that I don't get Reminders for Plants someone else looks after.
62. As a Member, I want to pause all my Reminders (e.g. on holiday), so that I'm not notified while away.
63. As a Member, I want Muting and pausing to affect only me, so that other Members still get their Reminders.
64. As a Member who has Muted a Plant or paused Reminders, I want due Plants to still appear in the Agenda, so that I can see the state of things.
65. As a Member, I want to be asked for notification permission at a sensible moment, with an explanation, so that I understand why it's needed.

### Main screen and layout

66. As a Member opening the app, I want an Agenda of Plants grouped by when they're due (Overdue, Today, Tomorrow, This week, Later), so that I immediately see what to do.
67. As a Member, I want Room filter chips on the Agenda, so that I can focus on one Room.
68. As a Member, I want a round Watered button on every Agenda row that turns into Not watered once tapped (moving the Plant to "Watered today"), so that common actions and their correction are one tap.
69. As a Member on a tablet, I want the layout to use the extra width responsively, so that the app is comfortable on larger screens.
70. As a Member, I want changes made by other Members (new Plants, Waterings) to appear without restarting the app, so that what I see is current.

### Distribution

71. As the Household's organiser, I want to install the Android app directly from a file on phones and tablets for free, so that Android use costs nothing.
72. As the Household's organiser, I want to distribute the iOS app to Members through TestFlight as internal testers, so that iPhone users can install it without App Store review.

## Implementation Decisions

- **Platform** (ADR 0001): a single React Native + Expo codebase in TypeScript, targeting Android and iOS. Development and manual testing are Android-first. Android builds are distributed as an installable file. iOS is distributed through TestFlight to internal testers once an Apple Developer Program membership is in place. The UI is in English, with strings kept in one place so translation can be added later. Layouts are responsive for phones and tablets.
- **Backend** (ADR 0002): Supabase provides authentication (email one-time code), a Postgres database with row-level security scoped to the Member's Household, file storage for Plant photos (private to the Household), realtime updates, scheduled jobs and server-side functions. Netlify is not used.
- **Modules**:
  - **Watering rules (deep, pure module)**, shared by the app and the server-side Reminder job, with no I/O. Its interface answers:
    - *Due date* for a Plant, given its Waterings, Watering intervals and the Household's Winter dates (the interval in force on the day of the last Watering applies).
    - *Due status* (due in N days / due today / overdue by N days) given a date.
    - *Reminder plan*: given the Household's Plants and Waterings, each Member's Reminder settings (time, style, paused, Mutes, snoozes) and the current instant, the list of Reminders to deliver to each Member right now (per-Plant or one digest).
    - *Care suggestion*: given a Perenual watering benchmark (e.g. "5-7" days) and an optional description, the suggested summer interval (midpoint, rounded) and winter interval (summer × 2), plus the description.
    - *Species check*: given the saved Species and a new Identification result, whether to prompt "Change Species?" (top candidate differs and its confidence is at least 50%).
    - *Winter test*: whether a date falls in Winter, including Winter ranges that wrap past New Year.
  - **Data access layer in the app**: typed queries and mutations against Supabase (Households, Members, Rooms, Plants, Waterings, Member Reminder settings, Mutes, snoozes), plus realtime subscriptions to refresh screens.
  - **Offline Watering queue in the app**: Watered taps (from the app or from a notification action while the app is in the background) are written to a persistent on-device queue and flushed to Supabase when connectivity returns. Each queued Watering carries a client-generated id so retries are idempotent.
  - **Server-side functions**:
    - *Join Household by invite code*.
    - *Identify*: accepts a photo and calls Pl@ntNet with the server-held key. Returns the top 3 candidates (scientific name, common names, confidence, reference image URLs).
    - *Species search*: prefix and common-name autocomplete over a cached copy of Pl@ntNet's species list (English common names), refreshed periodically and stored in the database.
    - *Care suggestion*: given a Species, looks it up in Perenual (search by scientific name, then species details for the watering benchmark) and in Wikipedia's page summary for a description, then applies the Watering rules' Care suggestion. Results are cached per Species so Perenual's free 100 requests/day limit is not a concern. Returns "no suggestion" when nothing is found.
    - *Send Reminders*: a scheduled job runs every few minutes. It loads each Household's state, asks the Watering rules for the Reminder plan, and sends push notifications through Expo's push service to each Member's registered devices. It records what was sent so a Reminder isn't duplicated within a day.
  - **Push and notification actions**: the app registers each device's Expo push token against the Member. The per-Plant Reminder uses a notification category with **Watered** and **Tomorrow** actions that do not bring the app to the foreground. The digest uses **Watered all**. When a Watering is recorded, the server sends a silent/data push to the other Members' devices so the app can dismiss that Plant's displayed Reminder.
- **Data model** (conceptual; all rows scoped to a Household):
  - Household: name, invite code, Winter start (month/day), Winter end (month/day), creator.
  - Member: belongs to exactly one Household. Reminder time (default 19:00, in the device's time zone), Reminder style (per-Plant or digest), Reminders paused flag.
  - Room: name.
  - Plant: Room, Name, Species (optional: scientific name plus common name), description, photo reference, summer Watering interval, winter Watering interval.
  - Watering: Plant, Member, watered-at, client id. The Plant's first Watering is created from "Last watered?".
  - Mute: Member + Plant.
  - Snooze: Member + Plant + until.
  - Device: Member + push token + platform.
  - Species cache and Care suggestion cache.
- **Rules enforced by the backend**:
  - Data is only visible to its Household.
  - Only the creator can remove a Member, and any Member can leave.
  - A Room with Plants cannot be deleted.
  - When the last Member leaves, the Household is deleted with all its data and photos.
  - Undo removes only the latest Watering of a Plant.
- **Pl@ntNet**: the free tier (500 identifications/day) is used under its attribution terms. The API key never ships in the app.
- **Perenual**: the free tier is used for non-commercial personal use. Its coverage is limited to its first 3,000 species, so missing Care suggestions are expected and handled.

## Testing Decisions

- A good test exercises external behaviour through a module's public interface (inputs in, observable results out) and never asserts on internal structure, so refactors don't break tests.
- **Seam 1, Watering rules (primary).** Fast unit tests with no device or network cover:
  - Due dates across the Winter boundary (including the 30 October example) and Winter ranges that wrap past New Year
  - overdue counting
  - the Reminder plan for per-Plant vs digest, Reminder time, Mutes, pause, snooze, daily repetition, and not re-sending a Reminder already sent
  - Care suggestion parsing (ranges, single values, missing data)
  - the Species check threshold

  Most tests live here.
- **Seam 2, Supabase backend as seen by each Member.** Integration tests against a local Supabase instance sign in as different Members and verify:
  - Household isolation
  - joining by invite code (valid and invalid)
  - creator-only removal
  - leaving, and last-Member deletion
  - the Room-with-Plants deletion block
  - undo of the latest Watering
  - idempotent queued Waterings (the same client id sent twice records one Watering)
- **Seam 3, outside services.** Pl@ntNet, Perenual, Wikipedia and Expo push are reached only through server-side functions. Tests replace them with fakes at that boundary. Real services are exercised manually.
- **Not automated in v1:** screens, notification action handling and the camera are verified manually on an Android phone and tablet (and later on iPhone via TestFlight).
- There is no prior art: the repo is empty, so these tests set the patterns.

## Out of Scope

- Home-screen widgets.
- A tablet-specific layout beyond responsive screens (deferred to a UI design pass).
- Shared Household devices (a device used by several Members).
- Belonging to multiple Households.
- Invite links (only typed invite codes).
- Sign in with Apple or Google.
- Photo galleries or growth history (one photo per Plant).
- Muting per Room. Assigning Plants to specific Members.
- AI-generated Care suggestions (Claude as a fallback can be added later).
- Translations other than English.
- Automatic watering hardware.
- Public App Store or Google Play listings.
- A website or web app.

## Further Notes

- Domain vocabulary is defined in `GLOSSARY.md`; decisions in `docs/adr/0001-native-expo-app-android-first.md` and `docs/adr/0002-supabase-is-the-whole-backend.md`.
- The main screen design was settled by a UI prototype: the **Agenda** layout (variant C), kept on branch `prototype/main-screen`. Other screens follow its visual direction.
- iOS needs a paid Apple Developer Program membership ($99/year) for TestFlight and push notifications. Android development is free.
- Each TestFlight build expires after 90 days, so iPhone users need a fresh build at least that often.
- iOS distribution through TestFlight is deferred until the Apple Developer Program membership is bought. It will be a ready-for-human ticket then; the iOS build must keep working throughout, but nobody tests on iPhone yet.
- Research (2026-10-20): expo-notifications runs notification-action JavaScript with the app closed only on Android. On iOS, a "Watered" action that records the Watering without opening the app needs extra native work (unverified how much). Revisit when the iOS TestFlight ticket is written; Android behaviour is unaffected.
