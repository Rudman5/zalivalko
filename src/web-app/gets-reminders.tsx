import type { ReactNode } from 'react';

import { thisDeviceGets } from './this-device';

/**
 * Whether this device gets Reminders: the native app always, the website only as the
 * Home Screen app on an iPhone or iPad with web push (whatThisBrowserGets). The one place
 * that decides; screens use WithReminders.
 */
export const getsReminders: boolean = thisDeviceGets === 'reminders';

/** Shows its children (the Reminder card, Reminder settings, Mute) only where this device gets Reminders. */
export function WithReminders({ children }: { children: ReactNode }) {
  return getsReminders ? <>{children}</> : null;
}
