import { isInWinter, type Winter } from './winter.ts';

/** A Plant's summer and winter Watering intervals, in days. */
export type WateringIntervals = { summer: number; winter: number };

/**
 * The day (`YYYY-MM-DD`) a Plant next needs Watering: the day of its last Watering plus the
 * Watering interval in force on that day. Winter starting or ending later doesn't move it.
 */
export function dueDate(lastWateredOn: string, intervals: WateringIntervals, winter: Winter): string {
  return addDays(lastWateredOn, intervalInForce(lastWateredOn, intervals, winter));
}

/** The Watering interval in force on a calendar day (`YYYY-MM-DD`): winter's in Winter, else summer's. */
export function intervalInForce(day: string, intervals: WateringIntervals, winter: Winter): number {
  return isInWinter(day, winter) ? intervals.winter : intervals.summer;
}

/** Where a Plant stands on a given day relative to its Due date. */
export type DueStatus =
  | { kind: 'upcoming'; days: number }
  | { kind: 'today' }
  | { kind: 'overdue'; days: number };

/** The due status on `today` of a Plant whose Due date is `due` (both `YYYY-MM-DD`). */
export function dueStatus(due: string, today: string): DueStatus {
  const days = daysBetween(today, due);
  if (days > 0) return { kind: 'upcoming', days };
  if (days < 0) return { kind: 'overdue', days: -days };
  return { kind: 'today' };
}

/** Whole calendar days from `from` to `to` (both `YYYY-MM-DD`); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** The calendar day `days` after `date` (both `YYYY-MM-DD`); `days` may be negative. */
export function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar days are handled as UTC midnights, so daylight saving never shifts a day.
function toUtcMs(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}
