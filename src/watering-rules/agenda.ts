import { dueDate, dueStatus, type DueStatus, type WateringIntervals } from './due.ts';
import type { Winter } from './winter.ts';

/**
 * The Agenda's groups, in the order the main screen shows them. "Watered today" (shown under
 * Today) holds Plants whose latest Watering was today and can be undone.
 */
export const AGENDA_GROUPS = ['overdue', 'today', 'wateredToday', 'tomorrow', 'thisWeek', 'later'] as const;
export type AgendaGroup = (typeof AGENDA_GROUPS)[number];

/**
 * Which Agenda group a Plant with this due status belongs to, unless it was watered today.
 * "This week" is the next 2 to 7 days.
 */
export function agendaGroup(status: DueStatus): Exclude<AgendaGroup, 'wateredToday'> {
  if (status.kind === 'overdue') return 'overdue';
  if (status.kind === 'today') return 'today';
  if (status.days === 1) return 'tomorrow';
  return status.days <= 7 ? 'thisWeek' : 'later';
}

/** What the Agenda needs to know about a Plant. */
export type AgendaPlant = {
  name: string;
  /** The calendar day (`YYYY-MM-DD`) of its last Watering, in the Member's time zone. */
  lastWateredOn: string;
  /**
   * The day of the Watering before the last one, or null if the last is its only Watering
   * (which can't be undone, so the Plant is never "Watered today").
   */
  previousWateredOn?: string | null;
  intervals: WateringIntervals;
};

export type AgendaEntry<P> = { plant: P; dueDate: string; status: DueStatus };

/**
 * The Agenda on `today`: every Plant in its group, soonest (most overdue) Due date first and
 * then by Name.
 */
export function agenda<P extends AgendaPlant>(
  plants: readonly P[],
  today: string,
  winter: Winter,
): Record<AgendaGroup, AgendaEntry<P>[]> {
  const groups: Record<AgendaGroup, AgendaEntry<P>[]> = {
    overdue: [],
    today: [],
    wateredToday: [],
    tomorrow: [],
    thisWeek: [],
    later: [],
  };
  const entries = plants
    .map((plant) => {
      const due = dueDate(plant.lastWateredOn, plant.intervals, winter);
      return { plant, dueDate: due, status: dueStatus(due, today) };
    })
    .sort((a, b) =>
      a.dueDate === b.dueDate ? compareNames(a.plant.name, b.plant.name) : a.dueDate < b.dueDate ? -1 : 1,
    );
  for (const entry of entries) {
    const wateredToday = entry.plant.lastWateredOn === today && entry.plant.previousWateredOn != null;
    groups[wateredToday ? 'wateredToday' : agendaGroup(entry.status)].push(entry);
  }
  return groups;
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' });
}
