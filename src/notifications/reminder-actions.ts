// What the Watered and Tomorrow buttons on a per-Plant Reminder, and Watered all on a digest, do. Knows nothing of Expo or
// React Native: the app hands it the device (see reminder-action-task.ts), so it is the same
// whether the app was closed, in the background or open when the button was tapped.

import { localDayAndTime } from '../watering-rules/index.ts';

/** The notification category of a per-Plant Reminder, as sent by send-reminders. */
export const REMINDER_CATEGORY = 'reminder';
export const WATERED_ACTION = 'watered';
export const TOMORROW_ACTION = 'tomorrow';
/** The notification category of a digest, as sent by send-reminders, and its one button. */
export const DIGEST_CATEGORY = 'digest';
export const WATERED_ALL_ACTION = 'watered-all';

/** A tap on a notification button. */
export type ReminderActionResponse = {
  actionIdentifier: string;
  /** The displayed notification, for dismissing it. */
  notificationId: string;
  /** The notification's data: `{ type: 'reminder', plantId, day }` or `{ type: 'digest', plantIds, plantNames, day }`. */
  data: unknown;
};

/** What the action needs from the device. */
export type ReminderActionDevice = {
  /** The signed-in Member, read from the device (works offline), or null. */
  signedInMember(): Promise<string | null>;
  /** Saves a Watering in the offline queue. Resolves once it's saved on the device. */
  queueWatering(plantId: string, memberId: string): Promise<void>;
  /** Tries to send the queued Waterings now. */
  sendQueuedWaterings(): Promise<void>;
  snooze(plantId: string, through: string): Promise<void>;
  /** Removes the notification: Android doesn't when an action button is tapped. */
  dismiss(notificationId: string): Promise<void>;
  now(): Date;
  /** The device's IANA time zone. */
  timeZone(): string;
};

export type ReminderActionOutcome = 'watered' | 'snoozed' | 'ignored';

/**
 * Watered: records a Watering by the signed-in Member through the offline queue, so it's sent
 * later if there's no connection. Tomorrow: snoozes this Member's Reminder for the Plant through
 * the Reminder's day, so it next comes at their Reminder time the day after. Either way the
 * Reminder is dismissed. Watered all on a digest records a Watering of each Plant it lists, the
 * same way. Anything else (a tap on the Reminder itself) is left alone.
 */
export async function handleReminderAction(
  response: ReminderActionResponse,
  device: ReminderActionDevice,
): Promise<ReminderActionOutcome> {
  if (response.actionIdentifier === WATERED_ALL_ACTION) {
    const plantIds = digestPlantIds(response.data);
    return plantIds ? water(plantIds, response.notificationId, device) : 'ignored';
  }

  const plantId = reminderPlantId(response.data);
  if (!plantId) return 'ignored';

  if (response.actionIdentifier === WATERED_ACTION) return water([plantId], response.notificationId, device);

  if (response.actionIdentifier === TOMORROW_ACTION) {
    await quietly(device.dismiss(response.notificationId));
    // Through the day the Reminder was sent for, even when tapped after midnight. A Reminder
    // from before they said their day: today on the device's clock.
    // Not queued: that day's Reminder was already sent, so a lost snooze changes nothing.
    const day = reminderDay(response.data) ?? localDayAndTime(device.now(), device.timeZone()).day;
    await quietly(device.snooze(plantId, day));
    return 'snoozed';
  }

  return 'ignored';
}

/** Where tapping a Reminder itself takes the Member. */
export type ReminderTapDestination = { to: 'plant'; plantId: string } | { to: 'agenda' };

/** A per-Plant Reminder opens its Plant; a digest opens the Agenda; anything else, nothing. */
export function reminderTapDestination(data: unknown): ReminderTapDestination | null {
  const plantId = reminderPlantId(data);
  if (plantId) return { to: 'plant', plantId };
  if (typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'digest') {
    return { to: 'agenda' };
  }
  return null;
}

/** Queues a Watering of each Plant by the signed-in Member, dismisses the notification, sends. */
async function water(
  plantIds: readonly string[],
  notificationId: string,
  device: ReminderActionDevice,
): Promise<ReminderActionOutcome> {
  const memberId = await device.signedInMember();
  // Signed out: nothing can be recorded, so leave the Reminder up to open the app from.
  if (!memberId) return 'ignored';
  for (const plantId of plantIds) await device.queueWatering(plantId, memberId);
  await quietly(device.dismiss(notificationId));
  // Offline: the queue keeps them and sends them when the app is next opened.
  await quietly(device.sendQueuedWaterings());
  return 'watered';
}

function digestPlantIds(data: unknown): string[] | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, plantIds } = data as { type?: unknown; plantIds?: unknown };
  if (type !== 'digest' || !Array.isArray(plantIds) || plantIds.length === 0) return null;
  return plantIds.every((id) => typeof id === 'string') ? plantIds : null;
}

/** The Member's day a per-Plant Reminder was sent for (`YYYY-MM-DD`), if it says. */
function reminderDay(data: unknown): string | null {
  const { day } = data as { day?: unknown };
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function reminderPlantId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, plantId } = data as { type?: unknown; plantId?: unknown };
  return type === 'reminder' && typeof plantId === 'string' ? plantId : null;
}

async function quietly(attempt: Promise<void>): Promise<void> {
  try {
    await attempt;
  } catch {
    // Nothing more to do from a notification button.
  }
}
