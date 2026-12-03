// What the website's service worker does with a Web Push and with a tap on the notification it
// shows. Knows nothing of the service worker's globals: service-worker.ts hands it the worker's
// windows, so it is tested without a browser. Bundled into public/service-worker.js at build
// time (scripts/build-service-worker.mjs), so it imports only relative .ts files, no packages.

import { strings } from '../strings.ts';
import { asDigestData, asReminderData } from './payloads.ts';
import { reminderTapDestination, type ReminderTapDestination } from './reminder-actions.ts';

/** A notification as `registration.showNotification(title, options)` takes it. */
export type WebNotification = { title: string; options: { body: string; tag?: string; data: unknown } };

/** The tag every digest shows under: one digest at a time, the newest. */
const DIGEST_TAG = 'digest';

/**
 * The notification for a Web Push payload (`{ title, body, data }`, see send-reminders). A
 * per-Plant Reminder is tagged with its Plant's id, so a newer one replaces an older one. A push
 * it can't read still shows something: iOS revokes subscriptions that get pushes without one.
 */
export function webNotification(payload: unknown): WebNotification {
  if (!isObject(payload) || typeof payload.title !== 'string') {
    return { title: strings.appName, options: { body: '', data: null } };
  }
  const body = typeof payload.body === 'string' ? payload.body : '';
  const data = payload.data ?? null;
  const tag = asReminderData(data)?.plantId ?? (asDigestData(data) ? DIGEST_TAG : undefined);
  return { title: payload.title, options: { body, ...(tag ? { tag } : {}), data } };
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

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
