// Loads Pl@ntNet's species list into the species table, replacing the previous copy.
//
// Plain TypeScript with no imports, so the Edge Function (Deno) and the integration tests
// (Node, against a fake Pl@ntNet) run the same code.
//
// Pl@ntNet API: GET {url}/v2/species?api-key=…&lang=en&pageSize=…&page=… (page starts at 1)
// returns a JSON array of { scientificNameWithoutAuthor, commonNames, … }.
// https://my-api.plantnet.org/swagger.json

/** The database calls the refresh needs: supabase-js's `rpc`, with the secret key. */
// Loosely typed so that both a typed (Node) and an untyped (Deno) client fit.
export type SpeciesDatabase = {
  // deno-lint-ignore no-explicit-any
  rpc(fn: 'save_species' | 'remove_species_not_refreshed_since', args: any): PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export type RefreshOptions = {
  plantnet: { url: string; apiKey: string };
  db: SpeciesDatabase;
  /** Species per Pl@ntNet request. */
  pageSize?: number;
};

/** Pl@ntNet refused or failed. The previous species list is left as it was. */
export class PlantNetError extends Error {
  constructor(readonly status: number, detail: string) {
    super(`Pl@ntNet answered ${status}: ${detail}`);
    this.name = 'PlantNetError';
  }
}

type PlantNetSpecies = { scientificNameWithoutAuthor?: unknown; commonNames?: unknown };

const DEFAULT_PAGE_SIZE = 1000;
// A stop in case Pl@ntNet ignores paging and keeps answering full pages.
const MAX_PAGES = 1000;

/**
 * Saves every species Pl@ntNet lists, with its English common names, then removes the species
 * it no longer lists. If anything fails part-way, nothing is removed.
 */
export async function refreshSpeciesList({
  plantnet,
  db,
  pageSize = DEFAULT_PAGE_SIZE,
}: RefreshOptions): Promise<{ species: number }> {
  const refreshedAt = new Date().toISOString();
  let saved = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const species = await fetchPage(plantnet, page, pageSize);
    if (species.length > 0) saved += await call(db, 'save_species', { species_page: species, refreshed_at: refreshedAt });
    if (species.length < pageSize) {
      await call(db, 'remove_species_not_refreshed_since', { refreshed_at: refreshedAt });
      return { species: saved };
    }
  }
  throw new Error(`Pl@ntNet's species list is longer than ${MAX_PAGES} pages`);
}

async function fetchPage(
  plantnet: RefreshOptions['plantnet'],
  page: number,
  pageSize: number,
): Promise<{ scientificName: string; commonNames: string[] }[]> {
  const url = new URL('/v2/species', plantnet.url);
  url.search = new URLSearchParams({
    'api-key': plantnet.apiKey,
    lang: 'en',
    pageSize: String(pageSize),
    page: String(page),
  }).toString();
  const response = await fetch(url);
  if (!response.ok) {
    // The URL carries the API key, so it never goes into the error.
    throw new PlantNetError(response.status, (await response.text()).slice(0, 200));
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new PlantNetError(response.status, 'expected a list of species');
  return (body as PlantNetSpecies[])
    .filter((s) => typeof s.scientificNameWithoutAuthor === 'string')
    .map((s) => ({
      scientificName: s.scientificNameWithoutAuthor as string,
      commonNames: Array.isArray(s.commonNames)
        ? s.commonNames.filter((n): n is string => typeof n === 'string')
        : [],
    }));
}

async function call(db: SpeciesDatabase, fn: Parameters<SpeciesDatabase['rpc']>[0], args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  return data as number;
}
