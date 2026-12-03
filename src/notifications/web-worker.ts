// What the website's service worker does with a Web Push and with a tap on the notification it
// shows. Knows nothing of the service worker's globals: service-worker.ts hands it the worker's
// notifications and windows, so it is tested without a browser. Bundled into public/service-worker.js at build
// time (scripts/build-service-worker.mjs), so it imports only relative .ts files, no packages.

import { strings } from '../strings.ts';
import { asDigestData, asReminderData, asWebWateredData, isObject, type WebWateredData } from './payloads.ts';
import { reminderTapDestination, type ReminderTapDestination } from './reminder-actions.ts';
import { dismissWateredReminders, type WateredPushDevice } from './watered-push.ts';

/** A notification as `registration.showNotification(title, options)` takes it. */
export type WebNotification = { title: string; options: { body: string; tag?: string; data: unknown } };

/** The tag every digest shows under: one digest at a time, the newest. */
const DIGEST_TAG = 'digest';

/** A Web Push payload as read once: its title (null if it has none), body and data. */
type ReadPush = { title: string | null; body: string; data: unknown };

function readPush(payload: unknown): ReadPush {
  if (!isObject(payload)) return { title: null, body: '', data: null };
  return {
    title: typeof payload.title === 'string' ? payload.title : null,
    body: typeof payload.body === 'string' ? payload.body : '',
    data: payload.data ?? null,
  };
}

/**
 * The notification for a Web Push payload (`{ title, body, data }`, see send-reminders). A
 * per-Plant Reminder is tagged with its Plant's id, so a newer one replaces an older one. A push
 * it can't read still shows something: iOS revokes subscriptions that get pushes without one.
 */
export function webNotification(payload: unknown): WebNotification {
  return notificationFor(readPush(payload));
}

function notificationFor({ title, body, data }: ReadPush): WebNotification {
  if (title === null) return { title: strings.appName, options: { body: '', data: null } };
  const tag = asReminderData(data)?.plantId ?? (asDigestData(data) ? DIGEST_TAG : undefined);
  return { title, options: { body, ...(tag ? { tag } : {}), data } };
}

/** A notification the worker shows, as `registration.getNotifications()` lists it. */
export type ShownNotification = { data: unknown; close(): void };

/** What showing a push needs from the worker: its registration's notifications. */
export type WorkerNotifications = {
  getNotifications(): Promise<ShownNotification[]>;
  showNotification(title: string, options: WebNotification['options']): Promise<unknown>;
};

/**
 * Shows a Web Push. A watered push (another Member watered a Plant) replaces that Plant's
 * Reminder with who watered it, and a digest listing the Plant with one listing the Plants still
 * due (the same logic as on Android, watered-push.ts), or with All watered if none are left.
 * It always shows something, as iOS requires: who watered it, if the Reminder is gone already.
 *
 * Story 24 (no notification when no Reminder is up) holds only as far as the database decides
 * it: a watered push reaches a browser only if its Member was sent a Reminder for the Plant
 * today. A Member who has since dismissed that Reminder still gets "Watered by": iOS revokes a
 * subscription whose pushes show nothing, so the worker can't stay silent. Deliberate; see
 * docs/notes/08-web-push.md.
 */
export async function showPush(payload: unknown, notifications: WorkerNotifications): Promise<void> {
  const push = readPush(payload);
  const watered = asWebWateredData(push.data);
  if (!watered) {
    const { title, options } = notificationFor(push);
    await notifications.showNotification(title, options);
    return;
  }

  const shown = await notifications.getNotifications();
  const hadReminder = shown.some((n) => asReminderData(n.data)?.plantId === watered.plantId);
  const hadDigest = shown.some((n) => asDigestData(n.data)?.plantIds.includes(watered.plantId));
  let digestLeft = false;
  const device: WateredPushDevice = {
    presentedNotifications: async () => shown.map((n, i) => ({ id: String(i), data: n.data })),
    dismiss: async (id) => shown[Number(id)]?.close(),
    present: async (digest) => {
      digestLeft = true;
      await notifications.showNotification(digest.title, { body: digest.body, tag: DIGEST_TAG, data: digest.data });
    },
  };
  await dismissWateredReminders({ data: watered }, device);

  if (hadDigest && !digestLeft) {
    const { title, options } = allWateredNotification(watered);
    await notifications.showNotification(title, options);
  }
  if (hadReminder || !hadDigest) {
    await notifications.showNotification(push.title ?? watered.plantName, {
      body: push.body,
      tag: watered.plantId,
      data: watered,
    });
  }
}

function allWateredNotification(watered: WebWateredData): WebNotification {
  return {
    title: strings.reminders.allWateredTitle,
    options: {
      body: strings.reminders.allWateredBody(watered.plantName, watered.wateredBy),
      tag: DIGEST_TAG,
      data: watered,
    },
  };
}

/** The app's address for a tapped notification's data: the Plant, or the Agenda. */
export function tapAddress(data: unknown): string {
  const destination = reminderTapDestination(data);
  return destination ? addressOf(destination) : '/';
}

function addressOf(destination: ReminderTapDestination): string {
  if (destination.to === 'plant') return `/plants/${encodeURIComponent(destination.plantId)}`;
  return `/?${WATERED_ALL_PARAM}=${encodeURIComponent(destination.plantIds.join(','))}`;
}

/** The Agenda's address parameter listing the Plants of a tapped digest, for Watered all. */
export const WATERED_ALL_PARAM = 'wateredAll';

/** An open window of the app, as the worker sees it. */
export type WorkerWindow = {
  url: string;
  focus(): Promise<unknown>;
  postMessage(message: TapMessage): void;
};

/** What the tap needs from the worker. */
export type WorkerWindows = {
  /** The app's open windows. */
  openWindows(): Promise<WorkerWindow[]>;
  openWindow(address: string): Promise<unknown>;
};

const TAP_MESSAGE = 'zalivalko.reminder-tap';

/** What the worker tells an open window when a notification is tapped. */
export type TapMessage = { type: typeof TAP_MESSAGE; destination: ReminderTapDestination };

/**
 * A tap on a notification: focuses the open app and tells it where to go, so it switches screen
 * without reloading. With the app closed, opens it at that address instead.
 */
export async function openFromTap(data: unknown, windows: WorkerWindows): Promise<void> {
  const destination = reminderTapDestination(data);
  const [open] = await windows.openWindows();
  if (!open) {
    await windows.openWindow(destination ? addressOf(destination) : '/');
    return;
  }
  // Told first, so the app switches screen even if the browser refuses to focus it.
  if (destination) open.postMessage({ type: TAP_MESSAGE, destination });
  await open.focus();
}

/** The destination in a message from the worker, or null if it isn't a tap message. */
export function asTapMessage(message: unknown): ReminderTapDestination | null {
  if (!isObject(message) || message.type !== TAP_MESSAGE || !isObject(message.destination)) return null;
  const { destination } = message;
  if (destination.to === 'plant' && typeof destination.plantId === 'string') {
    return { to: 'plant', plantId: destination.plantId };
  }
  if (destination.to === 'agenda' && Array.isArray(destination.plantIds)) {
    return { to: 'agenda', plantIds: destination.plantIds.filter((id): id is string => typeof id === 'string') };
  }
  return null;
}
