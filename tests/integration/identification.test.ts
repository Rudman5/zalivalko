import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold } from '../../src/data/households.ts';
import { IdentificationError, identifyPlant } from '../../src/data/identification.ts';
import { identifySpecies } from '../../supabase/functions/identify/identify.ts';
import { FakePlantNet, type PlantNetIdentifyResult } from './fake-plantnet.ts';
import { localSupabase, newAppClient, resetData, signInAsNewPerson } from './helpers.ts';

let plantnet: FakePlantNet;
beforeAll(async () => {
  plantnet = await FakePlantNet.start();
});
afterAll(() => plantnet.stop());
beforeEach(() => {
  plantnet.identifyResults = [];
  plantnet.identifyFailsWith = null;
  plantnet.identifyRequests.length = 0;
});

// The first bytes of a JPEG are enough for the fake.
const photo = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).buffer, contentType: 'image/jpeg' };

function identify(apiKey = FakePlantNet.apiKey, url = plantnet.url) {
  return identifySpecies({ plantnet: { url, apiKey }, photo });
}

const image = (name: string) => ({
  url: { o: `https://img.test/${name}-o.jpg`, m: `https://img.test/${name}-m.jpg`, s: `https://img.test/${name}-s.jpg` },
  author: `Author of ${name}`,
  license: 'cc-by-sa',
});

const candidates: PlantNetIdentifyResult[] = [
  {
    score: 0.84,
    species: { scientificNameWithoutAuthor: 'Monstera deliciosa', commonNames: ['Swiss cheese plant', 'Ceriman'], genus: {}, family: {} },
    images: [image('monstera1'), image('monstera2')],
  },
  {
    score: 0.07,
    species: { scientificNameWithoutAuthor: 'Monstera adansonii', commonNames: [] },
    images: [],
  },
  {
    score: 0.031,
    species: { scientificNameWithoutAuthor: 'Philodendron bipinnatifidum', commonNames: ['Lacy tree philodendron'] },
    images: [image('philodendron')],
  },
  {
    score: 0.01,
    species: { scientificNameWithoutAuthor: 'Epipremnum aureum', commonNames: ['Pothos'] },
    images: [image('pothos')],
  },
];

describe('Identification by Pl@ntNet', () => {
  it('gives the top 3 candidate Species with confidence and reference pictures', async () => {
    plantnet.identifyResults = candidates;

    expect(await identify()).toEqual([
      {
        species: { scientificName: 'Monstera deliciosa', commonName: 'Swiss cheese plant' },
        commonNames: ['Swiss cheese plant', 'Ceriman'],
        confidence: 0.84,
        referenceImages: [
          { url: 'https://img.test/monstera1-m.jpg', author: 'Author of monstera1', license: 'cc-by-sa' },
          { url: 'https://img.test/monstera2-m.jpg', author: 'Author of monstera2', license: 'cc-by-sa' },
        ],
      },
      {
        species: { scientificName: 'Monstera adansonii', commonName: null },
        commonNames: [],
        confidence: 0.07,
        referenceImages: [],
      },
      {
        species: { scientificName: 'Philodendron bipinnatifidum', commonName: 'Lacy tree philodendron' },
        commonNames: ['Lacy tree philodendron'],
        confidence: 0.031,
        referenceImages: [{ url: 'https://img.test/philodendron-m.jpg', author: 'Author of philodendron', license: 'cc-by-sa' }],
      },
    ]);
  });

  it('sends the photo to every project, in English, with the server-held key', async () => {
    plantnet.identifyResults = candidates;

    await identify();

    expect(plantnet.identifyRequests).toHaveLength(1);
    const [request] = plantnet.identifyRequests;
    expect(request.project).toBe('all');
    expect(request.query.get('lang')).toBe('en');
    expect(request.query.get('include-related-images')).toBe('true');
    expect(request.images).toEqual([{ type: 'image/jpeg', size: 8 }]);
    expect(request.organs).toEqual(['auto']);
  });

  it('gives no candidates when Pl@ntNet recognises no Species', async () => {
    plantnet.identifyResults = [];

    expect(await identify()).toEqual([]);
  });

  it('fails clearly when Pl@ntNet refuses the key, fails, is over its daily limit or is unreachable, never leaking the key', async () => {
    plantnet.identifyResults = candidates;
    const refused = await identify('wrong-key').catch((e: unknown) => e);
    plantnet.identifyFailsWith = 500;
    const failed = await identify().catch((e: unknown) => e);
    plantnet.identifyFailsWith = 429;
    const overLimit = await identify().catch((e: unknown) => e);
    // A port nobody listens on any more.
    const closed = await FakePlantNet.start();
    const closedUrl = closed.url;
    await closed.stop();
    const unreachable = await identify(FakePlantNet.apiKey, closedUrl).catch((e: unknown) => e);

    expect(refused).toMatchObject({ name: 'PlantNetError', status: 401 });
    expect(failed).toMatchObject({ name: 'PlantNetError', status: 500 });
    expect(overLimit).toMatchObject({ name: 'PlantNetError', status: 429 });
    expect(unreachable).toMatchObject({ name: 'PlantNetError', status: 0 });
    for (const error of [refused, failed, overLimit, unreachable]) {
      const logged = [String(error), (error as Error).stack, JSON.stringify(error), String((error as Error).cause)];
      expect(logged.join('\n')).not.toContain(FakePlantNet.apiKey);
      expect(logged.join('\n')).not.toContain('wrong-key');
    }
  });
});

// The identify function's answers from Pl@ntNet itself are covered above; with no
// PLANTNET_API_KEY in the local function's secrets, these cover who may call it.
describe('the identify function', () => {
  beforeEach(resetData);

  it('is only for Members of a Household', async () => {
    const loner = await signInAsNewPerson();

    await expect(identifyPlant(newAppClient(), photo)).rejects.toEqual(new IdentificationError('not_signed_in'));
    await expect(identifyPlant(loner.client, photo)).rejects.toEqual(new IdentificationError('not_a_member'));
  });

  it('turns a Member away with photo_invalid when the photo is empty or not JPEG or PNG, before asking Pl@ntNet', async () => {
    const ana = await signInAsNewPerson();
    await createHousehold(ana.client, 'Flat');

    await expect(identifyPlant(ana.client, { bytes: new ArrayBuffer(0), contentType: 'image/jpeg' })).rejects.toEqual(
      new IdentificationError('photo_invalid'),
    );
    await expect(identifyPlant(ana.client, { ...photo, contentType: 'image/gif' })).rejects.toEqual(
      new IdentificationError('photo_invalid'),
    );
  });

  it('says the app is offline when the server cannot be reached', async () => {
    const closed = await FakePlantNet.start();
    const closedUrl = closed.url;
    await closed.stop();
    const offlineClient = createClient(closedUrl, localSupabase.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await expect(identifyPlant(offlineClient, photo)).rejects.toEqual(new IdentificationError('offline'));
  });
});
