import { describe, expect, it } from 'vitest';
import { agenda, agendaGroup, DEFAULT_WINTER, dueStatus } from './index.ts';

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

describe('agenda', () => {
  const plant = (name: string, lastWateredOn: string, summer = 7, winter = 14) => ({
    name,
    lastWateredOn,
    intervals: { summer, winter },
  });

  it('sorts each Plant into its group by Due date, most overdue first, then by Name', () => {
    const basil = plant('Basil', '2026-10-25', 3, 6); // due 28 Oct: overdue by 2
    const monstera = plant('Big monstera', '2026-10-23'); // due 30 Oct: today
    const aloe = plant('Aloe', '2026-10-20', 10, 20); // due 30 Oct: today
    const fern = plant('Fern', '2026-10-24', 3, 6); // due 27 Oct: overdue by 3
    const ivy = plant('Ivy', '2026-10-24'); // due 31 Oct: tomorrow
    const lily = plant('Peace lily', '2026-11-01', 6, 10); // due 11 Nov: later

    const groups = agenda([basil, monstera, aloe, fern, ivy, lily], today, DEFAULT_WINTER);

    expect(groups.overdue.map((e) => [e.plant.name, e.status])).toEqual([
      ['Fern', { kind: 'overdue', days: 3 }],
      ['Basil', { kind: 'overdue', days: 2 }],
    ]);
    expect(groups.today.map((e) => e.plant.name)).toEqual(['Aloe', 'Big monstera']);
    expect(groups.tomorrow.map((e) => e.plant.name)).toEqual(['Ivy']);
    expect(groups.thisWeek).toEqual([]);
    expect(groups.later.map((e) => [e.plant.name, e.dueDate])).toEqual([['Peace lily', '2026-11-11']]);
  });

  it('uses the Watering interval in force on the day of the last Watering', () => {
    const monstera = plant('Big monstera', '2026-10-30'); // summer: due 6 November

    const groups = agenda([monstera], '2026-11-02', DEFAULT_WINTER);

    expect(groups.thisWeek.map((e) => [e.dueDate, e.status])).toEqual([
      ['2026-11-06', { kind: 'upcoming', days: 4 }],
    ]);
  });
});

describe('agenda after a Watering', () => {
  const fern = (lastWateredOn: string, previousWateredOn: string | null) => ({
    name: 'Fern',
    lastWateredOn,
    previousWateredOn,
    intervals: { summer: 3, winter: 6 },
  });

  it('moves a Plant watered today, even before it was due, to Watered today with its new Due date', () => {
    // Watered 28 Oct, so due 31 Oct; watered again early, on 30 Oct.
    const groups = agenda([fern('2026-10-30', '2026-10-28')], today, DEFAULT_WINTER);

    expect(groups.wateredToday.map((e) => [e.plant.name, e.dueDate, e.status])).toEqual([
      ['Fern', '2026-11-02', { kind: 'upcoming', days: 3 }],
    ]);
    expect(groups.tomorrow).toEqual([]);
  });

  it('puts the Plant back in Overdue, as overdue as before, once that Watering is undone', () => {
    // Its previous Watering, on 24 Oct, made it due 27 Oct.
    const groups = agenda([fern('2026-10-24', null)], today, DEFAULT_WINTER);

    expect(groups.wateredToday).toEqual([]);
    expect(groups.overdue.map((e) => [e.dueDate, e.status])).toEqual([
      ['2026-10-27', { kind: 'overdue', days: 3 }],
    ]);
  });

  it('leaves a Plant whose only Watering is today (added today) in its group by Due date, as there is nothing to undo', () => {
    const groups = agenda([fern('2026-10-30', null)], today, DEFAULT_WINTER);

    expect(groups.wateredToday).toEqual([]);
    expect(groups.thisWeek.map((e) => e.dueDate)).toEqual(['2026-11-02']);
  });

  it('does not count a Watering yesterday as Watered today', () => {
    const groups = agenda([fern('2026-10-29', '2026-10-26')], today, DEFAULT_WINTER);

    expect(groups.wateredToday).toEqual([]);
    expect(groups.thisWeek.map((e) => e.dueDate)).toEqual(['2026-11-01']);
  });
});
