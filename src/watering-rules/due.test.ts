import { describe, expect, it } from 'vitest';
import { DEFAULT_WINTER, dueDate, dueStatus } from './index.ts';

const monstera = { summer: 7, winter: 14 };

describe('dueDate', () => {
  it('uses the summer Watering interval for a Watering on 30 October, even though Winter starts before it is due', () => {
    expect(dueDate('2026-10-30', monstera, DEFAULT_WINTER)).toBe('2026-11-06');
  });

  it('uses the winter Watering interval for a Watering on the first day of Winter', () => {
    expect(dueDate('2026-11-01', monstera, DEFAULT_WINTER)).toBe('2026-11-15');
  });

  it('carries a Winter Watering past New Year', () => {
    expect(dueDate('2026-12-25', monstera, DEFAULT_WINTER)).toBe('2027-01-08');
  });

  it('keeps the winter Watering interval for a Watering on the last day of Winter, even though summer starts before it is due', () => {
    expect(dueDate('2027-02-28', monstera, DEFAULT_WINTER)).toBe('2027-03-14');
  });

  it('switches back to the summer Watering interval the day after Winter ends', () => {
    expect(dueDate('2027-03-01', monstera, DEFAULT_WINTER)).toBe('2027-03-08');
  });

  it('follows the Household’s own Winter dates', () => {
    const southernWinter = { start: { month: 6, day: 1 }, end: { month: 8, day: 31 } };
    expect(dueDate('2026-07-01', monstera, southernWinter)).toBe('2026-07-15');
    expect(dueDate('2026-12-25', monstera, southernWinter)).toBe('2027-01-01');
  });

  it('uses the winter Watering interval in a custom Winter that wraps past New Year', () => {
    const longWinter = { start: { month: 10, day: 15 }, end: { month: 3, day: 15 } };
    expect(dueDate('2026-10-14', monstera, longWinter)).toBe('2026-10-21');
    expect(dueDate('2026-10-15', monstera, longWinter)).toBe('2026-10-29');
    expect(dueDate('2027-03-15', monstera, longWinter)).toBe('2027-03-29');
    expect(dueDate('2027-03-16', monstera, longWinter)).toBe('2027-03-23');
  });
});

describe('dueStatus', () => {
  it('is due in N days before the Due date', () => {
    expect(dueStatus('2026-11-06', '2026-10-30')).toEqual({ kind: 'upcoming', days: 7 });
    expect(dueStatus('2026-11-06', '2026-11-05')).toEqual({ kind: 'upcoming', days: 1 });
  });

  it('is due today on the Due date', () => {
    expect(dueStatus('2026-11-06', '2026-11-06')).toEqual({ kind: 'today' });
  });

  it('counts the days overdue after the Due date', () => {
    expect(dueStatus('2026-11-06', '2026-11-07')).toEqual({ kind: 'overdue', days: 1 });
    expect(dueStatus('2026-11-06', '2026-11-16')).toEqual({ kind: 'overdue', days: 10 });
  });

  it('counts overdue days across a month end and New Year', () => {
    expect(dueStatus('2026-12-30', '2027-01-02')).toEqual({ kind: 'overdue', days: 3 });
    expect(dueStatus('2027-02-27', '2027-03-01')).toEqual({ kind: 'overdue', days: 2 });
  });

  it('counts whole calendar days across a daylight-saving change', () => {
    // Europe moves its clocks on 25 October 2026.
    expect(dueStatus('2026-10-24', '2026-10-26')).toEqual({ kind: 'overdue', days: 2 });
  });
});
