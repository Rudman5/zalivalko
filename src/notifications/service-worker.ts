// The website's service worker, served at the site root as /service-worker.js and registered
// by the app (reminders.web.ts). scripts/build-service-worker.mjs bundles this file and what it
// imports into public/service-worker.js. It shows each Reminder pushed through Web Push and
// opens the app where a tap leads (web-worker.ts), and keeps the app's files for opening offline
// (../web-app/app-cache.ts). Never imported by the app itself.

import { cacheAppFiles, NO_APP_FILES, type AppCacheScope, type AppFiles } from '../web-app/app-cache.ts';

import { openFromTap, webNotification, type WorkerWindow } from './web-worker.ts';

// The few service worker types used here. The app's TypeScript lib is the DOM's, which lacks
// the worker's own (ServiceWorkerGlobalScope and its events).
type ExtendableEvent = { waitUntil(promise: Promise<unknown>): void };
type PushEvent = ExtendableEvent & { data: { json(): unknown } | null };
type NotificationEvent = ExtendableEvent & { notification: { data: unknown; close(): void } };
type ServiceWorkerScope = {
  addEventListener(type: 'install', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'push', listener: (event: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: NotificationEvent) => void): void;
  skipWaiting(): Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: {
    claim(): Promise<void>;
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<WorkerWindow[]>;
    openWindow(url: string): Promise<unknown>;
  };
};

const worker = self as unknown as ServiceWorkerScope;

// A new version takes over at once, so a deploy reaches open apps without waiting for every
// window to close.
worker.addEventListener('install', (event) => event.waitUntil(worker.skipWaiting()));
worker.addEventListener('activate', (event) => event.waitUntil(worker.clients.claim()));

worker.addEventListener('push', (event) => {
  let payload: unknown = null;
  try {
    payload = event.data?.json() ?? null;
  } catch {
    // Not JSON: webNotification still shows something.
  }
  const { title, options } = webNotification(payload);
  event.waitUntil(worker.registration.showNotification(title, options));
});

worker.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    openFromTap(event.notification.data, {
      openWindows: () => worker.clients.matchAll({ type: 'window', includeUncontrolled: true }),
      openWindow: (address) => worker.clients.openWindow(address),
    }),
  );
});

// The build puts this version's files here (scripts/build-service-worker.mjs).
declare const __APP_FILES__: AppFiles | undefined;
cacheAppFiles(self as unknown as AppCacheScope, typeof __APP_FILES__ === 'undefined' ? NO_APP_FILES : __APP_FILES__);
