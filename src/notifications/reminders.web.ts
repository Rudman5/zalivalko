// Reminders on the website, through Web Push: the browser's notification permission, its push
// subscription registered against the Member, and opening a Plant (or, for a digest, the Agenda
// with Watered all) when the service worker says a Reminder was tapped. The same interface as
// reminders.ts. Only the Home Screen app on an iPhone or iPad gets Reminders (thisDeviceGets);
// elsewhere this registers the service worker and nothing more.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { registerWebDevice, unregisterDevice } from '@/data/reminders';
import { supabase } from '@/lib/supabase';
import { thisDeviceGets } from '@/web-app/this-device';

import type * as Native from './reminders';
import { ASK_DISMISSED_KEY, syncTimeZone } from './reminders-shared';
import { asTapMessage, WATERED_ALL_PARAM } from './web-worker';

export { REMINDERS_CHANNEL_ID } from './payloads';
export type { NotificationPermission } from './reminders';

/** The endpoint of the subscription registered for the signed-in Member, to remove on sign-out. */
const ENDPOINT_KEY = 'zalivalko.webPushEndpoint';

const SERVICE_WORKER = '/service-worker.js';

const hasNotifications = typeof window !== 'undefined' && 'Notification' in window;
const hasServiceWorker = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

// Every page load registers the worker (built by scripts/build-service-worker.mjs). Where the
// browser has none, the website works without it.
if (hasServiceWorker) navigator.serviceWorker.register(SERVICE_WORKER, { scope: '/' }).catch(() => {});

export const notificationPermission: typeof Native.notificationPermission = async () => {
  if (!hasNotifications) return { status: 'denied', canAskAgain: false };
  const permission = Notification.permission;
  // A browser asks once: after a refusal, only its settings can allow notifications.
  if (permission === 'default') return { status: 'undetermined', canAskAgain: true };
  return { status: permission, canAskAgain: false };
};

/**
 * Asks for notification permission and, if given, registers this browser. iOS shows the prompt
 * only from a tap, so call this straight from one, before awaiting anything else.
 */
export const turnOnReminders: typeof Native.turnOnReminders = async () => {
  if (!hasNotifications) return false;
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await registerThisDevice();
  return true;
};

/** The VAPID public key from the build environment, as the bytes `subscribe` takes. */
function applicationServerKey(): Uint8Array<ArrayBuffer> | null {
  const key = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) return null;
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const bytes = new Uint8Array(a);
  return bytes.every((byte, i) => byte === b[i]);
}

/** This browser's push subscription for `key`, made now if there is none (or one for an old key). */
async function subscription(key: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const current = await pushManager.getSubscription();
  if (current && sameBytes(current.options.applicationServerKey, key)) return current;
  // Made with another key pair: push services would refuse the sender's.
  await current?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Registers this browser's push subscription for the signed-in Member, if permission was given. */
export const registerThisDevice: typeof Native.registerThisDevice = async () => {
  if (thisDeviceGets !== 'reminders' || !hasNotifications || !hasServiceWorker) return;
  if (Notification.permission !== 'granted') return;
  const key = applicationServerKey();
  // A build without the key can't subscribe: the website then has no Reminders.
  if (!key) return;
  const { endpoint, keys } = (await subscription(key)).toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) return;
  await registerWebDevice(supabase, { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
  await AsyncStorage.setItem(ENDPOINT_KEY, endpoint);
};

/**
 * Stops the signed-in Member's Reminders reaching this browser: removes its device and ends the
 * subscription. Call before signing out. Offline, the row stays, but the ended subscription is
 * forgotten when the push service next answers that it's gone.
 */
export const unregisterThisDevice: typeof Native.unregisterThisDevice = async () => {
  try {
    const endpoint = await AsyncStorage.getItem(ENDPOINT_KEY);
    if (endpoint) await unregisterDevice(supabase, endpoint);
  } finally {
    await AsyncStorage.removeItem(ENDPOINT_KEY);
    if (hasServiceWorker) {
      const registration = await navigator.serviceWorker.getRegistration();
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
    }
  }
};

/**
 * While a Member is signed in to a Household: keeps their time zone current and, with
 * permission granted, this browser's subscription registered, on every start.
 */
export const useReminderRegistration: typeof Native.useReminderRegistration = (membership) => {
  useEffect(() => {
    if (!membership) return;
    syncTimeZone().catch(() => {});
    registerThisDevice().catch(() => {});
  }, [membership]);
};

/**
 * Switches the open app to the Plant whose Reminder was tapped, or to the Agenda with Watered
 * all for a digest, when the service worker says so. With the app closed, the worker opens it
 * at that address instead. Used on the Agenda.
 */
export const useOpenPlantFromReminder: typeof Native.useOpenPlantFromReminder = () => {
  useEffect(() => {
    if (!hasServiceWorker) return;
    function onMessage(event: MessageEvent) {
      const destination = asTapMessage(event.data);
      if (!destination) return;
      if (destination.to === 'plant') {
        router.push({ pathname: '/plants/[id]', params: { id: destination.plantId } });
        return;
      }
      const params = { [WATERED_ALL_PARAM]: destination.plantIds.join(',') };
      // Back to the Agenda, from wherever the app was left.
      if (router.canDismiss()) router.dismissTo({ pathname: '/', params });
      else router.setParams(params);
    }
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
};

/**
 * Whether to show the Reminders card: only where this browser gets Reminders, while it hasn't
 * been asked yet and the Member hasn't said "Not now".
 */
export const useShouldAskForReminders: typeof Native.useShouldAskForReminders = () => {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (thisDeviceGets !== 'reminders' || !hasNotifications) return;
    AsyncStorage.getItem(ASK_DISMISSED_KEY)
      .then((dismissed) => setAsk(Notification.permission === 'default' && dismissed === null))
      .catch(() => {});
  }, []);
  return {
    ask,
    dismiss: () => {
      setAsk(false);
      AsyncStorage.setItem(ASK_DISMISSED_KEY, '1').catch(() => {});
    },
    done: () => setAsk(false),
  };
};
