import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { snoozeReminder } from '@/data/reminders';
import { deviceTimeZone } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { wateringQueue } from '@/watering-queue/app';

import {
  DIGEST_CATEGORY,
  handleReminderAction,
  REMINDER_CATEGORY,
  TOMORROW_ACTION,
  WATERED_ACTION,
  WATERED_ALL_ACTION,
  type ReminderActionDevice,
} from './reminder-actions';
import { REMINDERS_CHANNEL_ID } from './reminders';
import { dismissWateredReminders, type WateredPushDevice } from './watered-push';

// Wires the Watered and Tomorrow buttons on a Reminder, and Watered all on a digest, to
// handleReminderAction, and the silent push sent when another Member waters a Plant to
// dismissWateredReminders. Imported first by the app's entry (index.ts), because Android runs
// this task headless, without the app's screens, when a button is tapped or a data push arrives
// while the app is closed or in the background. While the app is open, the listeners get them
// instead. Push needs a development build.

const TASK = 'zalivalko-notification-action';

const device: ReminderActionDevice = {
  async signedInMember() {
    // Read from the device, so this works offline too.
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  },
  async queueWatering(plantId, memberId) {
    await wateringQueue.water(plantId, memberId);
  },
  sendQueuedWaterings: () => wateringQueue.flush(),
  snooze: (plantId, through) => snoozeReminder(supabase, plantId, through),
  dismiss: (notificationId) => Notifications.dismissNotificationAsync(notificationId),
  now: () => new Date(),
  timeZone: deviceTimeZone,
};

/** Each tap handled once, should both the task and the listener get it. */
const handled = new Set<string>();

function handle(response: Notifications.NotificationResponse): Promise<unknown> {
  const notificationId = response.notification.request.identifier;
  const key = `${notificationId}/${response.actionIdentifier}`;
  if (handled.has(key)) return Promise.resolve();
  handled.add(key);
  return handleReminderAction(
    { actionIdentifier: response.actionIdentifier, notificationId, data: response.notification.request.content.data },
    device,
  );
}

const shown: WateredPushDevice = {
  async presentedNotifications() {
    return (await Notifications.getPresentedNotificationsAsync()).map((n) => ({
      id: n.request.identifier,
      data: n.request.content.data,
    }));
  },
  dismiss: (notificationId) => Notifications.dismissNotificationAsync(notificationId),
  async present(digest) {
    await Notifications.scheduleNotificationAsync({
      content: { ...digest, sound: 'default' },
      trigger: { channelId: REMINDERS_CHANNEL_ID },
    });
  },
};

TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (data && 'actionIdentifier' in data) await handle(data).catch(() => {});
  // A data-only push: someone else watered a Plant.
  else if (data) await dismissWateredReminders(data, shown).catch(() => {});
  return Notifications.BackgroundNotificationTaskResult.NoData;
});
Notifications.registerTaskAsync(TASK).catch(() => {});
Notifications.addNotificationResponseReceivedListener((response) => {
  void handle(response).catch(() => {});
});
Notifications.addNotificationReceivedListener((notification) => {
  void dismissWateredReminders(notification, shown).catch(() => {});
});

// The buttons live on the device and must exist before a Reminder arrives, so set them up on
// every start (an app update can drop them). They don't open the app.
Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
  { identifier: WATERED_ACTION, buttonTitle: strings.reminders.wateredAction, options: { opensAppToForeground: false } },
  { identifier: TOMORROW_ACTION, buttonTitle: strings.reminders.tomorrowAction, options: { opensAppToForeground: false } },
]).catch(() => {});
Notifications.setNotificationCategoryAsync(DIGEST_CATEGORY, [
  { identifier: WATERED_ALL_ACTION, buttonTitle: strings.reminders.wateredAllAction, options: { opensAppToForeground: false } },
]).catch(() => {});
