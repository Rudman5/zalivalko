// What the device does with the silent push that send-watered-pushes sends when another Member
// waters a Plant: it dismisses that Plant's displayed Reminder, and takes the Plant off a
// displayed digest (dismissing it if that was its last Plant). Knows nothing of Expo or React
// Native: the app hands it the device (see reminder-action-task.ts), so it is the same whether
// the push arrived with the app closed, in the background or open.

import { strings } from '../strings.ts';
import { asDigestData, asReminderData, asWateredData, DIGEST_CATEGORY, type ReceivedDigest } from './payloads.ts';

/** What dismissing needs from the device. */
export type WateredPushDevice = {
  /** The notifications displayed now, with their data (see payloads.ts). */
  presentedNotifications(): Promise<{ id: string; data: unknown }[]>;
  dismiss(notificationId: string): Promise<void>;
  /** Shows a notification now, e.g. a digest that lists fewer Plants than the one it replaces. */
  present(notification: PresentedDigest): Promise<void>;
};

/** A digest as the device shows it again: the same as send-reminders sends it. */
export type PresentedDigest = {
  title: string;
  body: string;
  data: ReceivedDigest;
  categoryIdentifier: typeof DIGEST_CATEGORY;
};


/** Whether a notification's data is a watered push, which is never shown. */
export function isWateredPush(data: unknown): boolean {
  return asWateredData(data) !== null;
}

/**
 * Dismisses every displayed Reminder for the Plant a watered push is about, and replaces each
 * displayed digest listing it with one listing only its other Plants (or just dismisses it if
 * there are none), so Watered all covers only those; returns how many notifications it cleared.
 * Anything else is ignored. Dismissing twice is harmless, as the push may reach both the
 * background task and the app's listener.
 */
export async function dismissWateredReminders(payload: unknown, device: WateredPushDevice): Promise<number> {
  const plantId = asWateredData(pushData(payload))?.plantId;
  if (!plantId) return 0;
  let cleared = 0;
  for (const shown of await device.presentedNotifications()) {
    if (asReminderData(shown.data)?.plantId === plantId) {
      await device.dismiss(shown.id);
      cleared++;
      continue;
    }
    const digest = asDigestData(shown.data);
    if (!digest?.plantIds.includes(plantId)) continue;
    await device.dismiss(shown.id);
    cleared++;
    const rest = withoutPlant(digest, plantId);
    if (rest) await device.present(rest);
  }
  return cleared;
}

/** The digest listing only its other Plants, so Watered all covers just those; null if none. */
function withoutPlant(digest: ReceivedDigest, plantId: string): PresentedDigest | null {
  const keep = digest.plantIds.map((id, i) => ({ id, name: digest.plantNames?.[i] })).filter((p) => p.id !== plantId);
  if (keep.length === 0) return null;
  // Names line up with the ids unless a malformed push said otherwise; then no list of names.
  const names = digest.plantNames?.length === digest.plantIds.length ? keep.map((p) => p.name!) : undefined;
  const data: ReceivedDigest = { type: 'digest', plantIds: keep.map((p) => p.id) };
  if (names) data.plantNames = names;
  if (digest.day) data.day = digest.day;
  return {
    title: strings.reminders.digestTitle(keep.length),
    body: names ? strings.reminders.digestBody(names) : '',
    data,
    categoryIdentifier: DIGEST_CATEGORY,
  };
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
