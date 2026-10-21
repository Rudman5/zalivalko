// Identification: asks Pl@ntNet which Species a photo shows.
//
// Plain TypeScript with only relative imports, so the Edge Function (Deno) and the
// integration tests (Node, against a fake Pl@ntNet) run the same code.
//
// Pl@ntNet API: POST {url}/v2/identify/all?api-key=…&lang=en&nb-results=3&include-related-images=true
// with multipart `images` (JPEG or PNG) and one `organs` per image. It answers
// { results: [{ score, species: { scientificNameWithoutAuthor, commonNames }, images: [{ url: { m }, author, license }] }] },
// best first, or 404 when it recognises no Species.
// https://my-api.plantnet.org/swagger.json

import { callPlantNet, type PlantNetConfig, strings } from '../_shared/plantnet.ts';

export { OutsideServiceError } from '../_shared/plantnet.ts';

/** How many candidates Identification gives. */
export const MAX_CANDIDATES = 3;
const MAX_REFERENCE_IMAGES = 3;

/** A picture of a Plant to identify. Pl@ntNet takes JPEG and PNG. */
export type IdentifyPhoto = { bytes: ArrayBuffer; contentType: string };

/** A Pl@ntNet picture of a Species, credited to its author under its licence. */
export type ReferenceImage = { url: string; author: string; license: string };

/** A Species the photo may show, as Identification returns it. Same shape as in the app. */
export type Candidate = {
  /** The Species to save on the Plant: its English common name is the first Pl@ntNet gives. */
  species: { scientificName: string; commonName: string | null };
  /** Every English common name Pl@ntNet gives. */
  commonNames: string[];
  /** From 0 to 1. */
  confidence: number;
  referenceImages: ReferenceImage[];
};

type PlantNetResult = {
  score?: unknown;
  species?: { scientificNameWithoutAuthor?: unknown; commonNames?: unknown };
  images?: unknown;
};

/**
 * The top 3 candidate Species for the photo, most likely first, or none when Pl@ntNet
 * recognises nothing. Throws OutsideServiceError when Pl@ntNet refuses, fails or can't be reached.
 */
export async function identifySpecies({
  plantnet,
  photo,
}: {
  plantnet: PlantNetConfig;
  photo: IdentifyPhoto;
}): Promise<Candidate[]> {
  const form = new FormData();
  form.append('images', new Blob([photo.bytes], { type: photo.contentType }), 'photo');
  form.append('organs', 'auto');
  // Pl@ntNet answers 404 when it recognises no Species.
  const body = await callPlantNet(
    plantnet,
    '/v2/identify/all',
    { lang: 'en', 'nb-results': String(MAX_CANDIDATES), 'include-related-images': 'true' },
    { method: 'POST', body: form },
    { notFoundIsNull: true },
  );
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  return (results as PlantNetResult[])
    .filter((r) => typeof r.species?.scientificNameWithoutAuthor === 'string' && typeof r.score === 'number')
    .slice(0, MAX_CANDIDATES)
    .map((r) => {
      const commonNames = strings(r.species!.commonNames);
      return {
        species: { scientificName: r.species!.scientificNameWithoutAuthor as string, commonName: commonNames[0] ?? null },
        commonNames,
        confidence: r.score as number,
        referenceImages: referenceImages(r.images),
      };
    });
}

function referenceImages(images: unknown): ReferenceImage[] {
  if (!Array.isArray(images)) return [];
  return images
    .map((i) => i as { url?: { m?: unknown }; author?: unknown; license?: unknown })
    .filter((i) => typeof i.url?.m === 'string')
    .slice(0, MAX_REFERENCE_IMAGES)
    .map((i) => ({
      url: i.url!.m as string,
      author: typeof i.author === 'string' ? i.author : '',
      license: typeof i.license === 'string' ? i.license : '',
    }));
}
