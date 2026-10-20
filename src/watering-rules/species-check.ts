// Species check: whether a new photo of a Plant suggests its saved Species is wrong.

/** A candidate Species from Identification, with Pl@ntNet's confidence from 0 to 1. */
export type CheckedCandidate = { species: { scientificName: string }; confidence: number };

// Below this, Pl@ntNet is too unsure to question what the Household chose.
const MIN_CONFIDENCE = 0.5;

/**
 * The candidate to offer in "Change Species?", or null when there's nothing to ask. Takes
 * the Plant's saved Species and the Identification result, most likely first.
 */
export function speciesCheck<C extends CheckedCandidate>(
  saved: { scientificName: string } | null,
  candidates: readonly C[],
): C | null {
  const top = candidates[0];
  if (!saved || !top) return null;
  if (top.species.scientificName === saved.scientificName) return null;
  return top.confidence >= MIN_CONFIDENCE ? top : null;
}
