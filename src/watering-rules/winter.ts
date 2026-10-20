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

// Comparable position within a year; only the ordering matters.
function positionInYear({ month, day }: MonthDay): number {
  return month * 100 + day;
}
