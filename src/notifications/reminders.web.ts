// Reminders on the website: none yet. Browsers have no Expo push token, so this counterpart of
// reminders.ts keeps its interface and does nothing; the Reminder card and the device's Reminder
// settings are hidden (remindersOnThisDevice). Web push comes later.
import type * as Native from './reminders';

export { REMINDERS_CHANNEL_ID } from './payloads';
export type { NotificationPermission } from './reminders';

export const remindersOnThisDevice: typeof Native.remindersOnThisDevice = false;

export const notificationPermission: typeof Native.notificationPermission = async () => ({
  status: 'denied',
  canAskAgain: false,
});

export const turnOnReminders: typeof Native.turnOnReminders = async () => false;

export const registerThisDevice: typeof Native.registerThisDevice = async () => {};

export const unregisterThisDevice: typeof Native.unregisterThisDevice = async () => {};

export const useReminderRegistration: typeof Native.useReminderRegistration = () => {};

export const useOpenPlantFromReminder: typeof Native.useOpenPlantFromReminder = () => {};

export const useShouldAskForReminders: typeof Native.useShouldAskForReminders = () => ({
  ask: false,
  dismiss: () => {},
  done: () => {},
});
