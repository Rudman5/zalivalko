// Loads Pl@ntNet's species list into the species table, replacing the previous copy.
//
// Plain TypeScript with only relative imports, so the Edge Function (Deno) and the
// integration tests (Node, against a fake Pl@ntNet) run the same code.
//
// Pl@ntNet API: GET {url}/v2/species?api-key=…&lang=en&pageSize=…&page=… (page starts at 1)
// returns a JSON array of { scientificNameWithoutAuthor, commonNames, … }.
// https://my-api.plantnet.org/swagger.json

import { call, DatabaseError, type RpcDatabase } from '../_shared/database.ts';
import { callPlantNet, OutsideServiceError, type PlantNetConfig, strings } from '../_shared/plantnet.ts';

export { DatabaseError, OutsideServiceError };

/** The database calls the refresh needs. */
export type SpeciesDatabase = RpcDatabase<'save_species' | 'remove_species_not_refreshed_since'>;

export type RefreshOptions = {
  plantnet: PlantNetConfig;
  db: SpeciesDatabase;
  /** Species per Pl@ntNet request. */
  pageSize?: number;
};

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
    if (species.length > 0) {
      saved += (await call(db, 'save_species', { species_page: species, refreshed_at: refreshedAt })) as number;
    }
    if (species.length < pageSize) {
      await call(db, 'remove_species_not_refreshed_since', { refreshed_at: refreshedAt });
      return { species: saved };
    }
  }
  throw new Error(`Pl@ntNet's species list is longer than ${MAX_PAGES} pages`);
}

async function fetchPage(
  plantnet: PlantNetConfig,
  page: number,
  pageSize: number,
): Promise<{ scientificName: string; commonNames: string[] }[]> {
  const body = await callPlantNet(plantnet, '/v2/species', {
    lang: 'en',
    pageSize: String(pageSize),
    page: String(page),
  });
  if (!Array.isArray(body)) throw new OutsideServiceError('Pl@ntNet', 200, 'expected a list of species');
  return (body as PlantNetSpecies[])
    .filter((s) => typeof s.scientificNameWithoutAuthor === 'string')
    .map((s) => ({ scientificName: s.scientificNameWithoutAuthor as string, commonNames: strings(s.commonNames) }));
}
