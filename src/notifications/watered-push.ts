// What the device does with the silent push that send-watered-pushes sends when another Member
// waters a Plant: it dismisses that Plant's displayed Reminder. Knows nothing of Expo or React
// Native: the app hands it the device (see reminder-action-task.ts), so it is the same whether
// the push arrived with the app closed, in the background or open.

/** What dismissing needs from the device. */
export type WateredPushDevice = {
  /** The notifications displayed now, with their data, e.g. `{ type: 'reminder', plantId }`. */
  presentedNotifications(): Promise<{ id: string; data: unknown }[]>;
  dismiss(notificationId: string): Promise<void>;
};

/** Whether a notification's data is a watered push, which is never shown. */
export function isWateredPush(data: unknown): boolean {
  return plantIdOf(data, 'watered') !== null;
}

/**
 * Dismisses every displayed Reminder for the Plant a watered push is about; returns how many.
 * Anything else is ignored. Dismissing twice is harmless, as the push may reach both the
 * background task and the app's listener.
 */
export async function dismissWateredReminders(payload: unknown, device: WateredPushDevice): Promise<number> {
  const plantId = plantIdOf(pushData(payload), 'watered');
  if (!plantId) return 0;
  const reminders = (await device.presentedNotifications()).filter(
    (n) => plantIdOf(n.data, 'reminder') === plantId,
  );
  for (const reminder of reminders) await device.dismiss(reminder.id);
  return reminders.length;
}

/**
 * The push's data from what Expo hands over: in the background task, `{ data }` with the data
 * either as a JSON `dataString` (Android) or as keys; in the app's listener, a notification.
 */
function pushData(payload: unknown): unknown {
  const content = (payload as { request?: { content?: { data?: unknown } } } | null)?.request?.content;
  if (content) return content.data;
  const data = (payload as { data?: unknown } | null)?.data;
  if (typeof data !== 'object' || data === null) return null;
  const { dataString } = data as { dataString?: unknown };
  if (typeof dataString !== 'string') return data;
  try {
    return JSON.parse(dataString);
  } catch {
    return null;
  }
}

function plantIdOf(data: unknown, type: 'watered' | 'reminder'): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const fields = data as { type?: unknown; plantId?: unknown };
  return fields.type === type && typeof fields.plantId === 'string' ? fields.plantId : null;
}
