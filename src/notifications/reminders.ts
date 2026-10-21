import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Localization from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import {
  getMyReminderSettings,
  registerDevice,
  setMyReminderSettings,
  unregisterDevice,
} from '@/data/reminders';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

import { reminderTapDestination } from './reminder-actions';
import { isWateredPush } from './watered-push';

// Reminders on this device: the notification permission, the push token registered against the
// Member, keeping their time zone current, and opening a Plant (or, for a digest, the Agenda)
// when its Reminder is tapped.
// Push needs a development build (not Expo Go) with FCM credentials; see README.

/** The Android channel the send-reminders job posts to. */
export const REMINDERS_CHANNEL_ID = 'reminders';
const TOKEN_KEY = 'zalivalko.pushToken';
const ASK_DISMISSED_KEY = 'zalivalko.remindersAskDismissed';

// Show Reminders that arrive while the app is open, too, but never the silent push that
// someone watered a Plant.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const show = !isWateredPush(notification.request.content.data);
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

/** The device's IANA time zone, e.g. `Europe/Ljubljana`. */
export function deviceTimeZone(): string {
  return Localization.getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

async function ensureChannel(): Promise<void> {
  // Android 13+ only shows the permission prompt once a channel exists.
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
    name: strings.reminders.channelName,
    importance: Notifications.AndroidImportance.HIGH,
  });
}

export type NotificationPermission = 'granted' | 'undetermined' | 'denied';

export async function notificationPermission(): Promise<{ status: NotificationPermission; canAskAgain: boolean }> {
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  return { status: status as NotificationPermission, canAskAgain };
}

/** Asks for notification permission and, if given, registers this device. True if granted. */
export async function turnOnReminders(): Promise<boolean> {
  await ensureChannel();
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return false;
  await registerThisDevice();
  return true;
}

/** Registers this device's Expo push token for the signed-in Member, if permission was given. */
export async function registerThisDevice(): Promise<void> {
  if (!Device.isDevice || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return;
  await ensureChannel();
  if ((await Notifications.getPermissionsAsync()).status !== 'granted') return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  await registerDevice(supabase, { token, platform: Platform.OS });
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

/** Stops the signed-in Member's Reminders reaching this device. Call before signing out. */
export async function unregisterThisDevice(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await unregisterDevice(supabase, token);
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/** Keeps the Member's time zone, which their Reminder time is read in, the device's. */
async function syncTimeZone(): Promise<void> {
  const settings = await getMyReminderSettings(supabase);
  const timeZone = deviceTimeZone();
  if (settings && settings.timeZone !== timeZone) await setMyReminderSettings(supabase, { timeZone });
}

/**
 * While a Member is signed in to a Household: keeps their time zone current and this device
 * registered (push tokens can change). `membership` identifies the Member in their Household,
 * or is null outside one. Failures are retried on the next start.
 */
export function useReminderRegistration(membership: string | null): void {
  useEffect(() => {
    if (!membership) return;
    syncTimeZone().catch(() => {});
    registerThisDevice().catch(() => {});
  }, [membership]);
}

/**
 * Opens the Plant whose Reminder was tapped, or the Agenda for a digest, including when the tap
 * started the app. Used on the Agenda.
 */
export function useOpenPlantFromReminder(): void {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const destination = reminderTapDestination(response.notification.request.content.data);
    if (!destination) return;
    // Handled once: don't reopen the Plant every time this screen mounts again.
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    if (destination.to === 'plant') {
      router.push({ pathname: '/plants/[id]', params: { id: destination.plantId } });
    } else if (router.canDismiss()) {
      // Back to the Agenda, from wherever the app was left.
      router.dismissTo('/');
    }
  }, [response]);
}

/**
 * Whether to show the explanation before asking for notification permission: only while the
 * system hasn't been asked yet and the Member hasn't said "Not now".
 */
export function useShouldAskForReminders(): { ask: boolean; dismiss: () => void; done: () => void } {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!Device.isDevice) return;
    Promise.all([notificationPermission(), AsyncStorage.getItem(ASK_DISMISSED_KEY)])
      .then(([permission, dismissed]) =>
        setAsk(permission.status === 'undetermined' && permission.canAskAgain && dismissed === null),
      )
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
}
