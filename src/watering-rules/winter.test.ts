import { describe, expect, it } from 'vitest';
import { DEFAULT_WINTER, isInWinter, isValidMonthDay } from './index.ts';

describe('isInWinter', () => {
  it('treats a day in the middle of the default Winter as Winter', () => {
    expect(isInWinter('2026-12-15', DEFAULT_WINTER)).toBe(true);
  });

  it('treats a day in summer as not Winter', () => {
    expect(isInWinter('2026-07-10', DEFAULT_WINTER)).toBe(false);
  });

  it.each([
    ['2026-10-30', false],
    ['2026-10-31', false],
    ['2026-11-01', true],
    ['2027-01-01', true],
    ['2027-02-28', true],
    ['2027-03-01', false],
  ])('includes both ends of a Winter that wraps past New Year: %s is Winter = %s', (date, expected) => {
    expect(isInWinter(date, DEFAULT_WINTER)).toBe(expected);
  });

  it('handles a Winter that does not wrap past New Year', () => {
    const southernWinter = { start: { month: 6, day: 1 }, end: { month: 8, day: 31 } };
    expect(isInWinter('2026-05-31', southernWinter)).toBe(false);
    expect(isInWinter('2026-06-01', southernWinter)).toBe(true);
    expect(isInWinter('2026-08-31', southernWinter)).toBe(true);
    expect(isInWinter('2026-12-15', southernWinter)).toBe(false);
  });
});

describe('isInWinter with a Household’s custom Winter dates', () => {
  const longWinter = { start: { month: 10, day: 15 }, end: { month: 3, day: 15 } };

  it.each([
    ['2026-10-14', false],
    ['2026-10-15', true],
    ['2026-12-31', true],
    ['2027-01-01', true],
    ['2027-03-15', true],
    ['2027-03-16', false],
    ['2027-07-01', false],
  ])('wraps a custom Winter past New Year: %s is Winter = %s', (date, expected) => {
    expect(isInWinter(date, longWinter)).toBe(expected);
  });

  it('wraps a Winter that starts on 31 December and ends on 1 January', () => {
    const shortWinter = { start: { month: 12, day: 31 }, end: { month: 1, day: 1 } };
    expect(isInWinter('2026-12-30', shortWinter)).toBe(false);
    expect(isInWinter('2026-12-31', shortWinter)).toBe(true);
    expect(isInWinter('2027-01-01', shortWinter)).toBe(true);
    expect(isInWinter('2027-01-02', shortWinter)).toBe(false);
  });

  it('treats a Winter that starts and ends on the same day as that one day', () => {
    const oneDay = { start: { month: 1, day: 15 }, end: { month: 1, day: 15 } };
    expect(isInWinter('2027-01-14', oneDay)).toBe(false);
    expect(isInWinter('2027-01-15', oneDay)).toBe(true);
    expect(isInWinter('2027-01-16', oneDay)).toBe(false);
  });

  it('ends a Winter set to end on 29 February on 28 February in years without one', () => {
    const leapWinter = { start: { month: 11, day: 1 }, end: { month: 2, day: 29 } };
    expect(isInWinter('2027-02-28', leapWinter)).toBe(true);
    expect(isInWinter('2027-03-01', leapWinter)).toBe(false);
    expect(isInWinter('2028-02-29', leapWinter)).toBe(true);
    expect(isInWinter('2028-03-01', leapWinter)).toBe(false);
  });
});

describe('isValidMonthDay', () => {
  it.each([
    [{ month: 1, day: 1 }, true],
    [{ month: 2, day: 29 }, true],
    [{ month: 4, day: 30 }, true],
    [{ month: 12, day: 31 }, true],
    [{ month: 2, day: 30 }, false],
    [{ month: 4, day: 31 }, false],
    [{ month: 0, day: 1 }, false],
    [{ month: 13, day: 1 }, false],
    [{ month: 6, day: 0 }, false],
    [{ month: 6, day: 1.5 }, false],
  ])('accepts only a real day of the year: %o is valid = %s', (monthDay, expected) => {
    expect(isValidMonthDay(monthDay)).toBe(expected);
  });
});
