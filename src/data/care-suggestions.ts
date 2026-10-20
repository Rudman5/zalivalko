import type { Client } from './households.ts';

// Care suggestions come from the care-suggestion Edge Function, which looks the Species up in
// Perenual and Wikipedia (with the server-held Perenual key) and caches the answer per Species.

/** A proposed description and Watering intervals for a Species. Any part may be missing. */
export type CareSuggestion = {
  summerIntervalDays: number | null;
  winterIntervalDays: number | null;
  description: string | null;
  /** The Wikipedia page the description comes from, to credit alongside it. */
  descriptionUrl: string | null;
};

/**
 * The Care suggestion for a Species, or null when none is available. Throws when it couldn't
 * be fetched (no connection, or Perenual and Wikipedia failing).
 */
export async function getCareSuggestion(client: Client, scientificName: string): Promise<CareSuggestion | null> {
  const { data, error } = await client.functions.invoke<{ suggestion: CareSuggestion | null }>('care-suggestion', {
    body: { scientificName },
  });
  if (error) throw error;
  return data?.suggestion ?? null;
}
