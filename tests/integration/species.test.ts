import { FunctionsHttpError } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant, getPlant, PlantError, updatePlant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { searchSpecies } from '../../src/data/species.ts';
import { OutsideServiceError, refreshSpeciesList } from '../../supabase/functions/refresh-species/refresh.ts';
import { FakePlantNet } from './fake-plantnet.ts';
import { admin, newAppClient, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

async function flatWithTwoMembers() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const living = await createRoom(ana.client, 'Living room');
  return { ana, bor, living };
}

const fern = {
  name: 'Fern',
  description: '',
  summerIntervalDays: 4,
  winterIntervalDays: 8,
  lastWateredAt: '2026-10-18T09:30:00.000Z',
};

const swissCheese = { scientificName: 'Monstera deliciosa', commonName: 'Swiss cheese plant' };

describe("a Plant's Species", () => {
  it('is none unless the Member sets one', async () => {
    const { ana, living } = await flatWithTwoMembers();

    const plant = await createPlant(ana.client, { ...fern, roomId: living.id });

    expect(plant.species).toBeNull();
  });

  it('is set when adding a Plant, and every Member sees it', async () => {
    const { ana, bor, living } = await flatWithTwoMembers();

    const plant = await createPlant(ana.client, { ...fern, roomId: living.id, species: swissCheese });

    expect(plant.species).toEqual(swissCheese);
    expect((await getPlant(bor.client, plant.id)).species).toEqual(swissCheese);
  });

  it('can be changed, set without a common name, or cleared when editing', async () => {
    const { ana, living } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, { ...fern, roomId: living.id, species: swissCheese });
    const details = { ...fern, roomId: living.id };

    const changed = await updatePlant(ana.client, plant.id, {
      ...details,
      species: { scientificName: 'Nephrolepis exaltata', commonName: null },
    });
    expect(changed.species).toEqual({ scientificName: 'Nephrolepis exaltata', commonName: null });

    const cleared = await updatePlant(ana.client, plant.id, { ...details, species: null });
    expect(cleared.species).toBeNull();
  });

  it('needs a scientific name', async () => {
    const { ana, living } = await flatWithTwoMembers();

    await expect(
      createPlant(ana.client, {
        ...fern,
        roomId: living.id,
        species: { scientificName: '  ', commonName: 'Fern' },
      }),
    ).rejects.toEqual(new PlantError('species_invalid'));
  });
});

let plantnet: FakePlantNet;
beforeAll(async () => {
  plantnet = await FakePlantNet.start();
});
afterAll(() => plantnet.stop());
beforeEach(() => {
  plantnet.species = [];
  plantnet.failOnPage = null;
  plantnet.requests.length = 0;
});

/** Runs the refresh the way the refresh-species function does, against the fake Pl@ntNet. */
function refresh(pageSize = 2) {
  return refreshSpeciesList({
    plantnet: { url: plantnet.url, apiKey: FakePlantNet.apiKey },
    db: admin,
    pageSize,
  });
}

const houseplants = [
  { scientificNameWithoutAuthor: 'Monstera deliciosa', commonNames: ['Swiss cheese plant', 'Ceriman'] },
  { scientificNameWithoutAuthor: 'Monstera adansonii', commonNames: ["Adanson's monstera"] },
  { scientificNameWithoutAuthor: 'Nephrolepis exaltata', commonNames: ['Boston fern', 'Sword fern'] },
  { scientificNameWithoutAuthor: 'Ficus lyrata', commonNames: ['Fiddle-leaf fig'] },
  { scientificNameWithoutAuthor: 'Zamioculcas zamiifolia', commonNames: [] },
];

describe('refreshing the species list from Pl@ntNet', () => {
  it('loads every page, in English, with the server-held key', async () => {
    plantnet.species = houseplants;
    const { client } = await signInAsNewPerson();

    expect(await refresh()).toEqual({ species: 5 });

    expect(await searchSpecies(client, 'zamio')).toEqual([
      { scientificName: 'Zamioculcas zamiifolia', commonName: null },
    ]);
    expect(plantnet.requests.map((q) => q.get('page'))).toEqual(['1', '2', '3']);
    expect(plantnet.requests.every((q) => q.get('lang') === 'en')).toBe(true);
  });

  it('replaces the previous copy when re-run, and Plants keep their Species', async () => {
    plantnet.species = houseplants;
    await refresh();
    const { ana, living } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, {
      ...fern,
      roomId: living.id,
      species: { scientificName: 'Ficus lyrata', commonName: 'Fiddle-leaf fig' },
    });

    plantnet.species = [
      { scientificNameWithoutAuthor: 'Monstera deliciosa', commonNames: ['Split-leaf philodendron'] },
      { scientificNameWithoutAuthor: 'Ficus elastica', commonNames: ['Rubber plant'] },
    ];
    expect(await refresh()).toEqual({ species: 2 });

    expect(await searchSpecies(ana.client, 'monstera')).toEqual([
      { scientificName: 'Monstera deliciosa', commonName: 'Split-leaf philodendron' },
    ]);
    expect(await searchSpecies(ana.client, 'ficus')).toEqual([
      { scientificName: 'Ficus elastica', commonName: 'Rubber plant' },
    ]);
    expect((await getPlant(ana.client, plant.id)).species).toEqual({
      scientificName: 'Ficus lyrata',
      commonName: 'Fiddle-leaf fig',
    });
  });

  it('keeps the previous copy when Pl@ntNet fails part-way', async () => {
    plantnet.species = houseplants;
    await refresh();
    const { client } = await signInAsNewPerson();

    plantnet.species = [houseplants[0], houseplants[1], houseplants[2]];
    plantnet.failOnPage = 2;
    await expect(refresh()).rejects.toBeInstanceOf(OutsideServiceError);

    expect((await searchSpecies(client, 'ficus')).map((s) => s.scientificName)).toEqual(['Ficus lyrata']);
  });

  it('is refused by Pl@ntNet without the right key, and says so without leaking the key', async () => {
    plantnet.species = houseplants;

    const failure = refreshSpeciesList({ plantnet: { url: plantnet.url, apiKey: 'wrong-key' }, db: admin });

    await expect(failure).rejects.toMatchObject({ name: 'OutsideServiceError', service: 'Pl@ntNet', status: 401 });
    await expect(failure).rejects.not.toHaveProperty('message', expect.stringContaining('wrong-key'));
  });

  it("doesn't put the key in its errors when Pl@ntNet fails or can't be reached", async () => {
    plantnet.species = houseplants;
    plantnet.failOnPage = 1;
    const failed = await refresh().catch((e: unknown) => e);

    // A port nobody listens on any more.
    const closed = await FakePlantNet.start();
    const closedUrl = closed.url;
    await closed.stop();
    const unreachable = await refreshSpeciesList({
      plantnet: { url: closedUrl, apiKey: FakePlantNet.apiKey },
      db: admin,
    }).catch((e: unknown) => e);

    expect(failed).toMatchObject({ name: 'OutsideServiceError', service: 'Pl@ntNet', status: 500 });
    expect(unreachable).toMatchObject({ name: 'OutsideServiceError', service: 'Pl@ntNet', status: 0 });
    for (const error of [failed, unreachable]) {
      const logged = [String(error), (error as Error).stack, JSON.stringify(error), String((error as Error).cause)];
      expect(logged.join('\n')).not.toContain(FakePlantNet.apiKey);
    }
  });

  it("can't be done by a Member, who can only search", async () => {
    const { client } = await signInAsNewPerson();

    const { error } = await client.rpc('save_species', {
      species_page: [{ scientificName: 'Fake plant', commonNames: [] }],
      refreshed_at: new Date().toISOString(),
    });

    expect(error).not.toBeNull();
    expect(await searchSpecies(client, 'fake')).toEqual([]);
  });

  it("can't be started by a Member through the refresh-species function", async () => {
    const { client } = await signInAsNewPerson();

    const { error } = await client.functions.invoke('refresh-species', { method: 'POST' });

    expect(error).toBeInstanceOf(FunctionsHttpError);
    expect((error as FunctionsHttpError).context.status).toBe(403);
  });
});

describe('searching the species list', () => {
  beforeEach(async () => {
    plantnet.species = [
      ...houseplants,
      { scientificNameWithoutAuthor: 'Asplenium nidus', commonNames: ["Bird's-nest fern"] },
      { scientificNameWithoutAuthor: 'Fernandoa magnifica', commonNames: [] },
      { scientificNameWithoutAuthor: 'Pteris cretica', commonNames: ['Cretan brake', 'Ribbon fern'] },
      { scientificNameWithoutAuthor: 'Asparagus setaceus', commonNames: ['Common asparagus-fern'] },
    ];
    await refresh(100);
  });

  it('matches the start of a scientific name, in any case', async () => {
    const { client } = await signInAsNewPerson();

    expect(await searchSpecies(client, 'MONST')).toEqual([
      { scientificName: 'Monstera adansonii', commonName: "Adanson's monstera" },
      { scientificName: 'Monstera deliciosa', commonName: 'Swiss cheese plant' },
    ]);
  });

  it('matches common names, suggesting the common name that matched', async () => {
    const { client } = await signInAsNewPerson();

    expect(await searchSpecies(client, 'cheese')).toEqual([
      { scientificName: 'Monstera deliciosa', commonName: 'Swiss cheese plant' },
    ]);
    expect(await searchSpecies(client, 'ribbon')).toEqual([
      { scientificName: 'Pteris cretica', commonName: 'Ribbon fern' },
    ]);
  });

  it('lists scientific names starting with the text first, then names with a word starting with it, then the rest', async () => {
    const { client } = await signInAsNewPerson();

    expect(await searchSpecies(client, 'fern')).toEqual([
      { scientificName: 'Fernandoa magnifica', commonName: null },
      { scientificName: 'Asplenium nidus', commonName: "Bird's-nest fern" },
      { scientificName: 'Nephrolepis exaltata', commonName: 'Boston fern' },
      { scientificName: 'Pteris cretica', commonName: 'Ribbon fern' },
      { scientificName: 'Asparagus setaceus', commonName: 'Common asparagus-fern' },
    ]);
  });

  it('suggests nothing for fewer than 2 characters, and at most the number asked for', async () => {
    const { client } = await signInAsNewPerson();

    expect(await searchSpecies(client, ' m ')).toEqual([]);
    expect(await searchSpecies(client, 'a', 50)).toEqual([]);
    expect(await searchSpecies(client, 'ca', 2)).toHaveLength(2);
  });

  it('treats % and _ as plain characters', async () => {
    const { client } = await signInAsNewPerson();

    expect(await searchSpecies(client, '%%')).toEqual([]);
    expect(await searchSpecies(client, 'f_rn')).toEqual([]);
  });

  it('is only for people signed in', async () => {
    const { error } = await newAppClient().rpc('search_species', { query: 'monstera' });

    expect(error).not.toBeNull();
  });
});
