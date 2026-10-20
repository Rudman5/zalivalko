import { describe, expect, it } from 'vitest';
import { agendaGroup, dueStatus } from './index.ts';

const today = '2026-10-30';

describe('agendaGroup', () => {
  it.each([
    ['2026-10-20', 'overdue'],
    ['2026-10-29', 'overdue'],
    ['2026-10-30', 'today'],
    ['2026-10-31', 'tomorrow'],
    ['2026-11-01', 'thisWeek'],
    ['2026-11-06', 'thisWeek'],
    ['2026-11-07', 'later'],
    ['2027-01-15', 'later'],
  ])('puts a Plant due on %s into %s', (due, group) => {
    expect(agendaGroup(dueStatus(due, today))).toBe(group);
  });
});
