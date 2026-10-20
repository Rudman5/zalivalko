import { describe, expect, it } from 'vitest';
import { DEFAULT_WINTER, isInWinter } from './index.ts';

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
