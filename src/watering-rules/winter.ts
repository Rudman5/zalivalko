/** A day of the year, without a year. `month` is 1-12. */
export type MonthDay = { month: number; day: number };

/** The Household's Winter: from `start` to `end`, both inclusive. May wrap past New Year. */
export type Winter = { start: MonthDay; end: MonthDay };

export const DEFAULT_WINTER: Winter = {
  start: { month: 11, day: 1 },
  end: { month: 2, day: 28 },
};

/** Whether a calendar day (`YYYY-MM-DD`) falls in Winter. */
export function isInWinter(date: string, winter: Winter): boolean {
  const [, month, day] = date.split('-').map(Number);
  const today = positionInYear({ month, day });
  const start = positionInYear(winter.start);
  const end = positionInYear(winter.end);
  return start <= end ? start <= today && today <= end : today >= start || today <= end;
}

/**
 * The number of days a month can have, `month` 1-12. February counts 29, so a Winter may end
 * on 29 February (in other years it then ends on 28 February).
 */
export function daysInMonth(month: number): number {
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

/** Whether a month and day name a real day of the year (29 February included). */
export function isValidMonthDay({ month, day }: MonthDay): boolean {
  return Number.isInteger(month) && Number.isInteger(day) && day >= 1 && day <= daysInMonth(month);
}

// Comparable position within a year; only the ordering matters.
function positionInYear({ month, day }: MonthDay): number {
  return month * 100 + day;
}
