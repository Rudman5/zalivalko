import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { snoozeReminder } from '@/data/reminders';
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
import { deviceTimeZone } from './reminders';

// Wires the Watered and Tomorrow buttons on a Reminder, and Watered all on a digest, to
// handleReminderAction. Imported first
// by the app's entry (index.ts), because Android runs this task headless, without the app's
// screens, when a button is tapped while the app is closed or in the background. While the app
// is open, the response listener gets the tap instead. Push needs a development build.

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

TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  // A button tap; anything else (data-only pushes) isn't handled here yet.
  if (data && 'actionIdentifier' in data) await handle(data).catch(() => {});
  return Notifications.BackgroundNotificationTaskResult.NoData;
});
Notifications.registerTaskAsync(TASK).catch(() => {});
Notifications.addNotificationResponseReceivedListener((response) => {
  void handle(response).catch(() => {});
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
