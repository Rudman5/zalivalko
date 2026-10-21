// Calendar days (`YYYY-MM-DD`) in the device's time zone, which is the Member's. Which day an
// instant falls on is the Watering rules' localDay, as for the Reminder plan.
import * as Localization from 'expo-localization';

import { localDay } from '@/watering-rules';

/** The device's IANA time zone, e.g. `Europe/Ljubljana`. */
export function deviceTimeZone(): string {
  return Localization.getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

/** The calendar day an instant (an ISO string or Date) falls on, here. */
export function dayHere(instant: string | Date): string {
  return localDay(new Date(instant), deviceTimeZone());
}

/** Today, here. */
export function today(): string {
  return dayHere(new Date());
}

/**
 * The instant to record for a Watering `daysAgo` days ago: now for today, otherwise midday of
 * that day, so it stays on the same calendar day here.
 */
export function wateringInstant(daysAgo: number, now = new Date()): string {
  if (daysAgo === 0) return now.toISOString();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12).toISOString();
}

/** A calendar day as people read it, e.g. "Saturday 17 October". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
