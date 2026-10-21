import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import type { Client } from './households.ts';

// Care suggestions come from the care-suggestion Edge Function, which asks Perenual and
// Wikipedia about the Species (with the server-held Perenual key) and caches the answer.

/** A proposed description and Watering intervals for a Species. Any part may be missing. */
export type CareSuggestion = {
  summerIntervalDays: number | null;
  winterIntervalDays: number | null;
  description: string | null;
  /** The Wikipedia page the description comes from, to credit alongside it. */
  descriptionUrl: string | null;
};

/**
 * Why there's no Care suggestion to show. `offline`: the server couldn't be reached.
 * `suggestion_failed`: Perenual or Wikipedia failed; trying again later may work. `failed`:
 * anything else.
 */
export type CareSuggestionErrorReason = 'offline' | 'suggestion_failed' | 'failed';

export class CareSuggestionError extends Error {
  constructor(readonly reason: CareSuggestionErrorReason) {
    super(reason);
    this.name = 'CareSuggestionError';
  }
}

/**
 * The Care suggestion for a Species, or null when none is available. Throws
 * CareSuggestionError when it couldn't be made.
 */
export async function getCareSuggestion(client: Client, scientificName: string): Promise<CareSuggestion | null> {
  let result: Awaited<ReturnType<Client['functions']['invoke']>>;
  try {
    result = await client.functions.invoke<{ suggestion: CareSuggestion | null }>('care-suggestion', {
      body: { scientificName },
    });
  } catch {
    throw new CareSuggestionError('offline');
  }
  const { data, error } = result as { data: { suggestion?: CareSuggestion | null } | null; error: unknown };
  if (error) {
    if (error instanceof FunctionsFetchError) throw new CareSuggestionError('offline');
    if (error instanceof FunctionsHttpError) {
      const body = await (error.context as Response).json().catch(() => null);
      if (body?.error === 'suggestion_failed') throw new CareSuggestionError('suggestion_failed');
    }
    throw new CareSuggestionError('failed');
  }
  return data?.suggestion ?? null;
}
