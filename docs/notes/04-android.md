# Android without a local SDK

There is no Android SDK, adb, emulator or JDK on the dev Mac, and none is needed: EAS builds in the cloud and the phone installs the APK.

- Expo Go has no push notifications since SDK 53 (local notifications still work). Background notification tasks and Reminder action buttons need a development build too. Expo Go is only good for screens that use Expo Go's bundled modules.
- EAS free plan: 15 Android builds a month, low-priority queue, 45-minute timeout. Rebuild only after native changes (a native module, plugin config in `app.json`, the notification icon); JS reloads from Metro.
- `distribution: internal` on Android produces an APK, not an AAB. `eas build --local` needs the Android SDK and a JDK, so it isn't an option here.
- Push needs FCM V1: a Firebase project with the same Android package, `google-services.json`, and a service account key uploaded with `eas credentials`. `getExpoPushTokenAsync` also needs `extra.eas.projectId` from `eas init`.
- `console.log` from a headless task (app closed) never reaches Metro. For that, `brew install --cask android-platform-tools` (adb only) and `adb logcat | grep -i -E "ReactNativeJS|expo"` with USB or wireless debugging on.
