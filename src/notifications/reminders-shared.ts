// What reminders.ts (Android) and reminders.web.ts (the website) share.
import { getMyReminderSettings, setMyReminderSettings } from '@/data/reminders';
import { deviceTimeZone } from '@/lib/days';
import { supabase } from '@/lib/supabase';

/** Keeps the Member's time zone, which their Reminder time is read in, the device's. */
export async function syncTimeZone(): Promise<void> {
  const settings = await getMyReminderSettings(supabase);
  const timeZone = deviceTimeZone();
  if (settings && settings.timeZone !== timeZone) await setMyReminderSettings(supabase, { timeZone });
}

/** Set once the Member says "Not now" to the Reminders card. */
export const ASK_DISMISSED_KEY = 'zalivalko.remindersAskDismissed';
