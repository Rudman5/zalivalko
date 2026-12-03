// What Zalivalko's pushes carry, shared by the jobs that send them (send-reminders and
// send-watered-pushes, in Deno) and the app that handles them.
// Rules for this file, as for the Watering rules: no imports, no packages, no I/O.

/** The Android channel Reminders are posted to, created by the app. */
export const REMINDERS_CHANNEL_ID = 'reminders';
/** The notification category of a per-Plant Reminder, with Watered and Tomorrow buttons. */
export const REMINDER_CATEGORY = 'reminder';
/** The notification category of a digest, with its Watered all button. */
export const DIGEST_CATEGORY = 'digest';

/** The kinds of device Reminders reach: the app through Expo push, browsers through Web Push. */
export type DevicePlatform = 'android' | 'ios' | 'web';

/** A device Expo push reaches, by its push token. */
export type ExpoPlatform = Exclude<DevicePlatform, 'web'>;

/** A per-Plant Reminder: its Plant, and the Member's day it was sent for (`YYYY-MM-DD`). */
export type ReminderData = { type: 'reminder'; plantId: string; day: string };

/** A digest: the Plants it lists, with their names, and the Member's day it was sent for. */
export type DigestData = { type: 'digest'; plantIds: string[]; plantNames: string[]; day: string };

/** The silent push that another Member watered a Plant. */
export type WateredData = { type: 'watered'; plantId: string };

/**
 * The watered push as a browser gets it, which must show something: also the Plant's Name and
 * the waterer's name, for the notification that replaces the Reminder.
 */
export type WebWateredData = WateredData & { plantName: string; wateredBy: string };

/** What a pushed notification carries. */
export type PushData = ReminderData | DigestData | WateredData;

/** A per-Plant Reminder's data as received: one sent before Reminders carried their day lacks it. */
export type ReceivedReminder = Omit<ReminderData, 'day'> & { day?: string };

/** A digest's data as received: names (lined up with the ids) and day may be missing. */
export type ReceivedDigest = Pick<DigestData, 'type' | 'plantIds'> & Partial<Pick<DigestData, 'plantNames' | 'day'>>;

/** A per-Plant Reminder's data, or null if `data` isn't one. */
export function asReminderData(data: unknown): ReceivedReminder | null {
  if (!isObject(data) || data.type !== 'reminder' || typeof data.plantId !== 'string') return null;
  return { type: 'reminder', plantId: data.plantId, ...(isDay(data.day) ? { day: data.day } : {}) };
}

/** A digest's data, or null if `data` isn't one listing at least one Plant. */
export function asDigestData(data: unknown): ReceivedDigest | null {
  if (!isObject(data) || data.type !== 'digest' || !isStrings(data.plantIds) || data.plantIds.length === 0) return null;
  return {
    type: 'digest',
    plantIds: data.plantIds,
    ...(isStrings(data.plantNames) ? { plantNames: data.plantNames } : {}),
    ...(isDay(data.day) ? { day: data.day } : {}),
  };
}

/** A watered push's data, or null if `data` isn't one. */
export function asWateredData(data: unknown): WateredData | null {
  if (!isObject(data) || data.type !== 'watered' || typeof data.plantId !== 'string') return null;
  return { type: 'watered', plantId: data.plantId };
}

/** A browser's watered push data, or null if `data` isn't one with the Plant's and waterer's names. */
export function asWebWateredData(data: unknown): WebWateredData | null {
  const watered = asWateredData(data);
  if (!watered || !isObject(data) || typeof data.plantName !== 'string' || typeof data.wateredBy !== 'string') return null;
  return { ...watered, plantName: data.plantName, wateredBy: data.wateredBy };
}

/** Whether `value` is an object whose fields can be read, as received data must be checked. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
