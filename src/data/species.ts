import type { Client } from './households.ts';
import type { Species } from './plants.ts';

// Searching the cached copy of Pl@ntNet's species list, for autocompleting a Plant's Species.
// The refresh-species Edge Function keeps the copy up to date.

/** The shortest search that returns suggestions. */
export const MIN_SPECIES_QUERY_LENGTH = 2;

/**
 * Up to `maxResults` Species whose scientific or English common name contains `query`, in any
 * case. Scientific names starting with it come first. Each suggestion's common name is the one
 * that matched, if any. Fewer than 2 characters give no suggestions.
 */
export async function searchSpecies(client: Client, query: string, maxResults = 20): Promise<Species[]> {
  if (query.trim().length < MIN_SPECIES_QUERY_LENGTH) return [];
  const { data, error } = await client.rpc('search_species', { query, max_results: maxResults });
  if (error) throw new Error(error.message);
  return data.map((row) => ({ scientificName: row.scientific_name, commonName: row.common_name }));
}
