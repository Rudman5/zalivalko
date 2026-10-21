import { dueDate, dueStatus, type DueStatus, type WateringIntervals } from './due.ts';
import type { Winter } from './winter.ts';

/** What the Reminder plan needs to know about a Plant. */
export type ReminderPlant = {
  id: string;
  /** When it was last watered, as an ISO instant. Its day depends on each Member's time zone. */
  lastWateredAt: string;
  intervals: WateringIntervals;
};

/**
 * How a Member gets their Reminders: one per due Plant (the default), or a single daily digest
 * listing them all.
 */
export type ReminderStyle = 'plant' | 'digest';

/** A Member's Reminder settings, and what they have already been sent. */
export type ReminderMember = {
  id: string;
  /** Their Reminder time, `HH:MM` on a 24-hour clock in `timeZone`. */
  reminderTime: string;
  /** Their device's IANA time zone, e.g. `Europe/Ljubljana`. */
  timeZone: string;
  /** The Reminders already sent to them: which Plant, on which of their calendar days. */
  sent: readonly { plantId: string; day: string }[];
  /** The Plants this Member has Muted: they get no Reminders for them. */
  mutedPlantIds?: readonly string[];
  /** Whether they have paused all their Reminders (e.g. on holiday). */
  paused?: boolean;
  /**
   * Their Tomorrow taps: no Reminder for `plantId` on any of their calendar days up to and
   * including `through` (`YYYY-MM-DD`), so the next one comes at their Reminder time after it.
   */
  snoozes?: readonly { plantId: string; through: string }[];
  /** Per-Plant Reminders when left out. */
  reminderStyle?: ReminderStyle;
};

/** A Plant that is due or overdue on a Member's calendar day. */
export type DuePlant<P extends ReminderPlant = ReminderPlant> = {
  plant: P;
  dueDate: string;
  status: Exclude<DueStatus, { kind: 'upcoming' }>;
};

/** A per-Plant Reminder to deliver to a Member now: a Plant that is due. */
export type PlantReminder<P extends ReminderPlant = ReminderPlant> = DuePlant<P> & {
  kind: 'plant';
  memberId: string;
  /** The Member's calendar day (`YYYY-MM-DD`) it is sent on, for recording it as sent. */
  day: string;
};

/** A digest to deliver to a Member now: every due Plant they haven't been reminded of today. */
export type DigestReminder<P extends ReminderPlant = ReminderPlant> = {
  kind: 'digest';
  memberId: string;
  /** The Member's calendar day (`YYYY-MM-DD`) it is sent on, for recording its Plants as sent. */
  day: string;
  /** At least one. */
  plants: DuePlant<P>[];
};

/** One Reminder to deliver to a Member now. */
export type Reminder<P extends ReminderPlant = ReminderPlant> = PlantReminder<P> | DigestReminder<P>;

/**
 * The Reminders to deliver right now, for one Household. Once a Member's Reminder time has come
 * on their calendar day, they get one Reminder per Plant that is due or overdue, unless it was
 * already sent to them that day or they snoozed it (Tomorrow) through that day. An unwatered
 * Plant is so reminded again every day. A Member gets no Reminders for the Plants they have
 * Muted, and none at all while they have paused them.
 * A Member who chose the digest gets those Plants in one digest instead, at most one a day;
 * its Plants count as sent to them, each on its own, just like per-Plant Reminders, and a Plant
 * that becomes due after that day's digest went out waits for the next day's.
 * Members come in the given order, and each Member's Plants in the given order.
 */
export function reminderPlan<P extends ReminderPlant>(input: {
  now: string;
  winter: Winter;
  plants: readonly P[];
  members: readonly ReminderMember[];
}): Reminder<P>[] {
  const now = new Date(input.now);
  const reminders: Reminder<P>[] = [];
  for (const member of input.members) {
    if (member.paused) continue;
    const { day, time } = localDayAndTime(now, member.timeZone);
    if (time < member.reminderTime) continue;
    const digest = member.reminderStyle === 'digest';
    // At most one digest a day: anything sent today means today's has gone out.
    if (digest && member.sent.some((s) => s.day === day)) continue;
    const skipped = new Set(member.sent.filter((s) => s.day === day).map((s) => s.plantId));
    for (const plantId of member.mutedPlantIds ?? []) skipped.add(plantId);
    for (const snooze of member.snoozes ?? []) if (day <= snooze.through) skipped.add(snooze.plantId);
    const duePlants: DuePlant<P>[] = [];
    for (const plant of input.plants) {
      if (skipped.has(plant.id)) continue;
      const lastWateredOn = localDay(new Date(plant.lastWateredAt), member.timeZone);
      const due = dueDate(lastWateredOn, plant.intervals, input.winter);
      const status = dueStatus(due, day);
      if (status.kind === 'upcoming') continue;
      duePlants.push({ plant, dueDate: due, status });
    }
    if (digest) {
      if (duePlants.length > 0) reminders.push({ kind: 'digest', memberId: member.id, day, plants: duePlants });
    } else {
      for (const due of duePlants) reminders.push({ kind: 'plant', memberId: member.id, day, ...due });
    }
  }
  return reminders;
}

/** The calendar day (`YYYY-MM-DD`) an instant falls on in an IANA time zone. */
export function localDay(instant: Date, timeZone: string): string {
  return localDayAndTime(instant, timeZone).day;
}

/**
 * The calendar day (`YYYY-MM-DD`) and wall-clock time (`HH:MM`) of an instant in an IANA time
 * zone. Uses Intl, which is part of JavaScript itself (in Deno and Hermes), not a package.
 */
export function localDayAndTime(instant: Date, timeZone: string): { day: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
