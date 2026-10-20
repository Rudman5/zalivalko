import type { DueStatus } from './due.ts';

/** The Agenda's groups, in the order the main screen shows them. */
export const AGENDA_GROUPS = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later'] as const;
export type AgendaGroup = (typeof AGENDA_GROUPS)[number];

/** Which Agenda group a Plant with this due status belongs to. "This week" is the next 2 to 7 days. */
export function agendaGroup(status: DueStatus): AgendaGroup {
  if (status.kind === 'overdue') return 'overdue';
  if (status.kind === 'today') return 'today';
  if (status.days === 1) return 'tomorrow';
  return status.days <= 7 ? 'thisWeek' : 'later';
}
