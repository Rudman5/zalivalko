import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import type { Client } from './households.ts';
import type { Photo, Species } from './plants.ts';

// Identification: which Species a photo of a Plant shows, from Pl@ntNet through the identify
// Edge Function (which holds the Pl@ntNet key). Show the "Powered by Pl@ntNet" credit with
// the candidates.

/** A Pl@ntNet picture of a Species, credited to its author under its licence. */
export type ReferenceImage = { url: string; author: string; license: string };

/** A Species the photo may show. */
export type Candidate = {
  /** The Species to save on the Plant if the Member picks this candidate. */
  species: Species;
  /** Every English common name Pl@ntNet gives. */
  commonNames: string[];
  /** From 0 to 1. */
  confidence: number;
  referenceImages: ReferenceImage[];
};

/**
 * Why Identification failed. `offline`: the server couldn't be reached. `failed`: Pl@ntNet or
 * the server failed; trying again later may work.
 */
export type IdentificationErrorReason = 'offline' | 'failed' | 'photo_invalid' | 'not_signed_in' | 'not_a_member';

export class IdentificationError extends Error {
  constructor(readonly reason: IdentificationErrorReason) {
    super(reason);
    this.name = 'IdentificationError';
  }
}

const refusals: Record<string, IdentificationErrorReason> = {
  photo_invalid: 'photo_invalid',
  not_signed_in: 'not_signed_in',
  not_a_member: 'not_a_member',
};

/**
 * Up to 3 candidate Species for a photo of a Plant (JPEG or PNG), most likely first. None
 * when Pl@ntNet recognises nothing. Throws IdentificationError.
 */
export async function identifyPlant(client: Client, photo: Photo): Promise<Candidate[]> {
  let result: Awaited<ReturnType<Client['functions']['invoke']>>;
  try {
    result = await client.functions.invoke<{ candidates: Candidate[] }>('identify', {
      method: 'POST',
      body: photo.bytes,
      headers: { 'Content-Type': photo.contentType },
    });
  } catch {
    throw new IdentificationError('offline');
  }
  const { data, error } = result as { data: { candidates?: Candidate[] } | null; error: unknown };
  if (error) {
    if (error instanceof FunctionsFetchError) throw new IdentificationError('offline');
    if (error instanceof FunctionsHttpError) {
      const body = await (error.context as Response).json().catch(() => null);
      const refusal = typeof body?.error === 'string' ? refusals[body.error] : undefined;
      throw new IdentificationError(refusal ?? 'failed');
    }
    throw new IdentificationError('failed');
  }
  return Array.isArray(data?.candidates) ? data.candidates : [];
}
