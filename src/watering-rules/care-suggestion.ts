/** What the Care suggestion is made from: Perenual's watering benchmark and a description. */
export type CareSources = {
  /** Perenual's `watering_general_benchmark`, e.g. { value: "5-7", unit: "days" }. */
  wateringBenchmark: unknown;
  description: string | null;
};

export type CareSuggestion = {
  summerIntervalDays: number | null;
  winterIntervalDays: number | null;
  description: string | null;
};

/**
 * The Care suggestion for a Species: a summer Watering interval at the middle of Perenual's
 * benchmark (rounded), a winter one twice as long, and the description. Either part may be
 * missing; with neither, there is no suggestion.
 */
export function careSuggestion({ wateringBenchmark, description }: CareSources): CareSuggestion | null {
  const summer = benchmarkDays(wateringBenchmark);
  const text = description?.trim() ? fitDescription(description.trim()) : null;
  if (summer === null && text === null) return null;
  return {
    summerIntervalDays: summer,
    winterIntervalDays: summer === null ? null : Math.min(summer * 2, MAX_INTERVAL_DAYS),
    description: text,
  };
}

/** The longest description a Plant can have. */
const MAX_DESCRIPTION_LENGTH = 2000;

/** The description, shortened to its last whole sentence (or else word) that fits a Plant. */
function fitDescription(text: string): string {
  if (text.length <= MAX_DESCRIPTION_LENGTH) return text;
  const head = text.slice(0, MAX_DESCRIPTION_LENGTH);
  const sentenceEnd = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (sentenceEnd > 0) return head.slice(0, sentenceEnd + 1);
  const wordEnd = head.slice(0, MAX_DESCRIPTION_LENGTH - 1).lastIndexOf(' ');
  return `${head.slice(0, wordEnd > 0 ? wordEnd : MAX_DESCRIPTION_LENGTH - 1)}…`;
}

/** The longest Watering interval a Plant can have. */
const MAX_INTERVAL_DAYS = 365;

const DAYS_PER_UNIT: Record<string, number> = { day: 1, days: 1, week: 7, weeks: 7 };

// "5-7", "7", 7, '"5-7"', "5 - 7", "5–7" or "5 to 7".
const NUMBER = String.raw`(\d+(?:\.\d+)?)`;
const BENCHMARK_VALUE = new RegExp(String.raw`^${NUMBER}(?:\s*(?:-|–|to)\s*${NUMBER})?$`);

/** The summer Watering interval in days a benchmark suggests, or null if it can't be read. */
function benchmarkDays(benchmark: unknown): number | null {
  if (typeof benchmark !== 'object' || benchmark === null) return null;
  const { value, unit } = benchmark as { value?: unknown; unit?: unknown };
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const daysPerUnit = unit === undefined || unit === null ? 1 : DAYS_PER_UNIT[String(unit).trim().toLowerCase()];
  if (!daysPerUnit) return null;

  const match = BENCHMARK_VALUE.exec(String(value).replace(/"/g, '').trim());
  if (!match) return null;
  const low = Number(match[1]);
  const high = match[2] === undefined ? low : Number(match[2]);
  if (high < low || high <= 0) return null;

  const days = Math.max(1, Math.round(((low + high) / 2) * daysPerUnit));
  return days <= MAX_INTERVAL_DAYS ? days : null;
}
