// Makes a Species' Care suggestion from Perenual and Wikipedia, cached per Species.
//
// Plain TypeScript that imports only the Watering rules, so the Edge Function (Deno) and the
// integration tests (Node, against fake Perenual and Wikipedia) run the same code.
//
// Perenual: GET {url}/api/v2/species-list?key=…&q=<name> → { data: [{ id, scientific_name: [..] }] },
// then GET {url}/api/v2/species/details/{id}?key=… → { watering_general_benchmark: { value, unit } }.
// The free tier allows 100 requests a day and gives details only for species ids up to 3000;
// for later ids it answers "Upgrade Plans…" strings, which the Watering rules can't read.
// https://perenual.com/docs/api
// Wikipedia: GET {url}/api/rest_v1/page/summary/<title> → { type, extract, content_urls }.
// https://en.wikipedia.org/api/rest_v1/

import { careSuggestion } from '../../../src/watering-rules/index.ts';

/** A Care suggestion, with the Wikipedia page its description comes from (for the credit). */
export type SuggestedCare = {
  summerIntervalDays: number | null;
  winterIntervalDays: number | null;
  description: string | null;
  descriptionUrl: string | null;
};

/** The database calls suggesting care needs: supabase-js's `rpc`, with the secret key. */
// Loosely typed so that both a typed (Node) and an untyped (Deno) client fit.
export type CareSuggestionDatabase = {
  // deno-lint-ignore no-explicit-any
  rpc(fn: 'cached_care_suggestion' | 'save_care_suggestion', args: any): PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export type SuggestCareOptions = {
  perenual: { url: string; apiKey: string };
  wikipedia: { url: string };
  db: CareSuggestionDatabase;
  /** Now, for deciding whether a cached "nothing found" is old enough to ask the sources again. */
  now?: Date;
};

/**
 * Perenual or Wikipedia failed or couldn't be reached (status 0). Safe to log: Perenual's
 * request URL carries the API key, so neither it nor anything the service or fetch said
 * (which may quote the URL) goes into this error.
 */
export class CareSourceError extends Error {
  constructor(readonly source: 'Perenual' | 'Wikipedia', readonly status: number, problem: string) {
    super(status === 0 ? `${source} couldn't be reached: ${problem}` : `${source} answered ${status}: ${problem}`);
    this.name = 'CareSourceError';
  }
}

/** Reading or writing the cache failed. Its message is the database's, which never sees the key. */
export class CareCacheError extends Error {
  constructor(fn: string, message: string) {
    super(`${fn} failed: ${message}`);
    this.name = 'CareCacheError';
  }
}

/** A Species with nothing found is asked about again after this long, in case the sources learnt it. */
const RETRY_NOTHING_FOUND_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The Care suggestion for a Species, or null when there is none. The sources are asked about
 * each Species once and the answer cached, "nothing found" included. If a source fails, what the other found is
 * returned but not cached; if that's nothing, the failure is thrown.
 */
export async function suggestCare(
  scientificName: string,
  { perenual, wikipedia, db, now = new Date() }: SuggestCareOptions,
): Promise<SuggestedCare | null> {
  const name = scientificName.trim().replace(/\s+/g, ' ');
  const cached = (await call(db, 'cached_care_suggestion', { scientific_name: name })) as
    | (SuggestedCare & { lookedUpAt: string })
    | null;
  if (cached) {
    const { lookedUpAt, ...suggestion } = cached;
    const found = Object.values(suggestion).some((v) => v !== null);
    if (found) return suggestion;
    if (now.getTime() - Date.parse(lookedUpAt) < RETRY_NOTHING_FOUND_AFTER_DAYS * DAY_MS) return null;
  }

  const [benchmark, page] = await Promise.allSettled([
    perenualBenchmark(perenual, name),
    wikipediaSummary(wikipedia, name),
  ]);
  const suggestion = careSuggestion({
    wateringBenchmark: benchmark.status === 'fulfilled' ? benchmark.value : null,
    description: page.status === 'fulfilled' ? (page.value?.extract ?? null) : null,
  });
  const result: SuggestedCare | null = suggestion && {
    ...suggestion,
    descriptionUrl: suggestion.description && page.status === 'fulfilled' ? (page.value?.url ?? null) : null,
  };

  const failure = [benchmark, page].find((r) => r.status === 'rejected');
  if (failure) {
    if (result) return result;
    throw failure.reason;
  }
  await call(db, 'save_care_suggestion', {
    scientific_name: name,
    suggestion: result ?? { summerIntervalDays: null, winterIntervalDays: null, description: null, descriptionUrl: null },
  });
  return result;
}

/** Perenual's watering benchmark for exactly this Species, or null if it hasn't one. */
async function perenualBenchmark(perenual: SuggestCareOptions['perenual'], name: string): Promise<unknown> {
  const search = new URL('/api/v2/species-list', perenual.url);
  search.search = new URLSearchParams({ key: perenual.apiKey, q: name }).toString();
  const found = await getJson('Perenual', search);
  const list = isObject(found) && Array.isArray(found.data) ? found.data : null;
  if (!list) throw new CareSourceError('Perenual', 200, 'expected a list of species');

  // Only the Species itself: a cultivar or another Species could need different care.
  const wanted = name.toLowerCase();
  const match = list.find(
    (s): s is { id: number } =>
      isObject(s) && Number.isInteger(s.id) && namesOf(s.scientific_name).some((n) => n.trim().toLowerCase() === wanted),
  );
  if (!match) return null;

  const details = new URL(`/api/v2/species/details/${match.id}`, perenual.url);
  details.search = new URLSearchParams({ key: perenual.apiKey }).toString();
  const species = await getJson('Perenual', details);
  return isObject(species) ? species.watering_general_benchmark : null;
}

/** Wikipedia's summary of the page named after the Species, or null if there's none to use. */
async function wikipediaSummary(
  wikipedia: SuggestCareOptions['wikipedia'],
  name: string,
): Promise<{ extract: string; url: string | null } | null> {
  const title = encodeURIComponent(name.replace(/ /g, '_'));
  const page = await getJson('Wikipedia', new URL(`/api/rest_v1/page/summary/${title}`, wikipedia.url), {
    notFoundIsNull: true,
  });
  if (!isObject(page) || page.type !== 'standard' || typeof page.extract !== 'string') return null;
  const desktop = isObject(page.content_urls) && isObject(page.content_urls.desktop) ? page.content_urls.desktop : null;
  const url = desktop && typeof desktop.page === 'string' && desktop.page.startsWith('https://') ? desktop.page : null;
  return { extract: page.extract, url };
}

async function getJson(
  source: CareSourceError['source'],
  url: URL,
  { notFoundIsNull = false } = {},
): Promise<unknown> {
  // fetch's own errors can quote the URL, key included, so they're replaced, not wrapped.
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        accept: 'application/json',
        // Wikipedia asks API clients to say who they are.
        'user-agent': 'Zalivalko/1.0 (household plant-watering app)',
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new CareSourceError(source, 0, 'network error');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (notFoundIsNull && response.status === 404) return null;
    throw new CareSourceError(source, response.status, 'request failed');
  }
  try {
    return await response.json();
  } catch {
    throw new CareSourceError(source, response.status, 'unreadable answer');
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Perenual's scientific_name is a list of names, but take a lone string too. */
function namesOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((n): n is string => typeof n === 'string') : [];
}

async function call(db: CareSuggestionDatabase, fn: Parameters<CareSuggestionDatabase['rpc']>[0], args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new CareCacheError(fn, error.message);
  return data;
}
