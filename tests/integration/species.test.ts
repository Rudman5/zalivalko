import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant, getPlant, PlantError, updatePlant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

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
