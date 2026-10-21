# Notifications

Client-side behaviour comes from the expo-notifications 58.1 source and docs, and was checked by hand on Android. Server side (Edge Function → fake Expo push, pg_cron + pg_net → Edge Function) is verified by the integration tests.

## Action buttons and headless tasks
- Background notification actions are Android-only. Per `registerTaskAsync`'s JSDoc, the task runs for an action tap only on Android, when the app is backgrounded or killed. On iOS an `opensAppToForeground: false` action never reaches JS while the app is closed (a known v1 gap).
- With the app in the foreground the task is not run; `addNotificationResponseReceivedListener` fires instead. Handle both paths with one function.
- `opensAppToForeground` defaults to true: set false explicitly. The action field is `buttonTitle`.
- Categories live on the device: call `setNotificationCategoryAsync` on every start (58.x fixed buttons vanishing after an app update until the app was opened). Expo push messages name them with `categoryId`; local notifications with `content.categoryIdentifier`.
- `defineTask` must run at module scope in a file loaded before the router, which is why the entry is `index.ts`. Headless JS loads the whole bundle, so module side effects run.
- Android's auto-cancel covers only the body tap: dismiss the notification yourself after an action.
- The task's return enum is `BackgroundNotificationTaskResult` (the docs example's `BackgroundNotificationResult` is wrong). Foreground presentation uses `shouldShowBanner`/`shouldShowList`; `shouldShowAlert` is the old field.

## Data pushes (dismissing a Reminder elsewhere)
- No title or body makes a push data-only: Android doesn't show it and runs the task even when the app is killed. It needs `priority: "high"` to get through Doze, and Android may still drop it.
- On Android the task payload is `{ data: { dataString?: string, … } }`: parse `dataString`, falling back to top-level keys. 58.x also forwards background notifications to the task while in the foreground, so handling must be idempotent.
- iOS would need `contentAvailable: true` plus `enableBackgroundRemoteNotifications`, and Apple throttles these to a few an hour.
- Android `tag` may replace a displayed notification with the same tag, but whether Expo forwards it is unverified: dismiss by matching `data.plantId` instead.

## Expo push
- `POST https://exp.host/--/api/v2/push/send`, at most 100 messages per request, 4096-byte payloads, 600 notifications/s per project. `Authorization: Bearer <EXPO_ACCESS_TOKEN>` only with enhanced push security on.
- A ticket with `details.error === "DeviceNotRegistered"` means the app is gone: delete the device.
- Android 8+ needs a channel, created before asking for the token; pushes must name it in `channelId`. Android 13+ shows the permission prompt only once a channel exists.

## pg_cron + pg_net
- From the database container the functions are at `http://kong:8000` (the Docker network name). `127.0.0.1:54321` would be the db container itself (verified).
- `cron.job_run_details` saying "succeeded" only means the request was queued: check `net._http_response`.
- pg_cron also takes sub-minute schedules (`'10 seconds'`). Re-running `cron.schedule` with the same name updates the job; `cron.unschedule(name)` removes it.
- Keep URLs and keys in Vault, never in a migration.
