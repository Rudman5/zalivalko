import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import {
  createPlant,
  deletePlant,
  getPlant,
  listPlants,
  PlantError,
  updatePlant,
} from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { expectAboutNow, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

async function flatWithTwoMembers() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const balcony = await createRoom(ana.client, 'Balcony');
  const living = await createRoom(ana.client, 'Living room');
  return { ana, bor, flat, balcony, living };
}

const monstera = {
  name: 'Big monstera',
  description: 'Likes a misting.',
  summerIntervalDays: 7,
  winterIntervalDays: 14,
};

describe('adding a Plant', () => {
  it('puts it in its Room, where every Member sees it, with its first Watering credited to the Member who added it', async () => {
    const { ana, bor, living } = await flatWithTwoMembers();
    const lastWateredAt = '2026-10-18T09:30:00.000Z';

    const plant = await createPlant(bor.client, { ...monstera, roomId: living.id, lastWateredAt });

    expect(plant).toMatchObject({
      ...monstera,
      roomId: living.id,
      lastWatering: { wateredAt: lastWateredAt, memberId: bor.id },
    });
    expect(await listPlants(ana.client)).toEqual([plant]);
  });

  it('trims the Name and description', async () => {
    const { ana, living } = await flatWithTwoMembers();

    const plant = await createPlant(ana.client, {
      ...monstera,
      name: '  Fern ',
      description: ' Shade. ',
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
    });

    expect(plant).toMatchObject({ name: 'Fern', description: 'Shade.' });
  });

  it.each([
    ['a blank Name', { name: '   ' }, 'plant_name_invalid'],
    ['an overlong Name', { name: 'x'.repeat(61) }, 'plant_name_invalid'],
    ['a zero-day summer Watering interval', { summerIntervalDays: 0 }, 'watering_interval_invalid'],
    ['a winter Watering interval over a year', { winterIntervalDays: 366 }, 'watering_interval_invalid'],
    [
      'a last Watering in the future',
      { lastWateredAt: new Date(Date.now() + 2 * 86_400_000).toISOString() },
      'last_watered_in_future',
    ],
  ] as const)('refuses %s and adds nothing', async (_, change, reason) => {
    const { ana, living } = await flatWithTwoMembers();

    await expect(
      createPlant(ana.client, {
        ...monstera,
        roomId: living.id,
        lastWateredAt: new Date().toISOString(),
        ...change,
      }),
    ).rejects.toEqual(new PlantError(reason));
    expect(await listPlants(ana.client)).toEqual([]);
  });

  it('records a first Watering ahead of the server’s clock (a phone clock that’s fast) as now', async () => {
    const { ana, living } = await flatWithTwoMembers();
    const tenMinutesAhead = new Date(Date.now() + 10 * 60_000).toISOString();

    const plant = await createPlant(ana.client, { ...monstera, roomId: living.id, lastWateredAt: tenMinutesAhead });

    expect(Date.parse(plant.lastWatering!.wateredAt)).toBeLessThan(Date.parse(tenMinutesAhead));
    expectAboutNow(plant.lastWatering!.wateredAt);
  });
});

describe('editing a Plant', () => {
  it('lets any Member change its details and move it to another Room, keeping its Waterings', async () => {
    const { ana, bor, balcony, living } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: '2026-10-18T09:30:00.000Z',
    });

    const edited = await updatePlant(bor.client, plant.id, {
      roomId: balcony.id,
      name: 'Monstera',
      description: '',
      summerIntervalDays: 5,
      winterIntervalDays: 10,
    });

    expect(edited).toEqual({
      ...plant,
      roomId: balcony.id,
      name: 'Monstera',
      description: '',
      summerIntervalDays: 5,
      winterIntervalDays: 10,
    });
    expect(await getPlant(ana.client, plant.id)).toEqual(edited);
  });

  it('refuses invalid details and keeps the old ones', async () => {
    const { ana, living } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
    });

    await expect(
      updatePlant(ana.client, plant.id, { ...monstera, roomId: living.id, name: '' }),
    ).rejects.toEqual(new PlantError('plant_name_invalid'));
    expect(await listPlants(ana.client)).toEqual([plant]);
  });
});

describe('where a Plant’s description comes from', () => {
  const wikipedia = 'https://en.wikipedia.org/wiki/Monstera_deliciosa';

  it('is recorded with a Care suggestion’s description, for crediting Wikipedia', async () => {
    const { ana, bor, living } = await flatWithTwoMembers();

    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
      descriptionSourceUrl: wikipedia,
    });

    expect(plant.descriptionSourceUrl).toBe(wikipedia);
    expect((await getPlant(bor.client, plant.id)).descriptionSourceUrl).toBe(wikipedia);
  });

  it('is none for a description the Member wrote', async () => {
    const { ana, living } = await flatWithTwoMembers();

    const plant = await createPlant(ana.client, { ...monstera, roomId: living.id, lastWateredAt: new Date().toISOString() });

    expect(plant.descriptionSourceUrl).toBeNull();
  });

  it('stays while the description does, and is cleared once it is edited away', async () => {
    const { ana, living, balcony } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
      descriptionSourceUrl: wikipedia,
    });

    const moved = await updatePlant(ana.client, plant.id, { ...monstera, roomId: balcony.id, name: 'Monstera' });
    expect(moved.descriptionSourceUrl).toBe(wikipedia);

    const rewritten = await updatePlant(ana.client, plant.id, { ...monstera, roomId: balcony.id, description: 'Mine now.' });
    expect(rewritten.descriptionSourceUrl).toBeNull();
  });

  it('refuses a source that isn’t a web address', async () => {
    const { ana, living } = await flatWithTwoMembers();

    await expect(
      createPlant(ana.client, {
        ...monstera,
        roomId: living.id,
        lastWateredAt: new Date().toISOString(),
        descriptionSourceUrl: 'javascript:alert(1)',
      }),
    ).rejects.toEqual(new PlantError('plant_description_invalid'));
  });
});

describe('deleting a Plant', () => {
  it('removes it, with its Waterings, for every Member', async () => {
    const { ana, bor, living } = await flatWithTwoMembers();
    const fern = await createPlant(ana.client, {
      ...monstera,
      name: 'Fern',
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
    });
    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
    });

    await deletePlant(bor.client, plant.id);

    expect(await listPlants(ana.client)).toEqual([fern]);
    const waterings = await ana.client.from('waterings').select('plant_id');
    expect(waterings.data).toEqual([{ plant_id: fern.id }]);
  });

  it('says so when the Plant is already gone', async () => {
    const { ana, bor, living } = await flatWithTwoMembers();
    const plant = await createPlant(ana.client, {
      ...monstera,
      roomId: living.id,
      lastWateredAt: new Date().toISOString(),
    });
    await deletePlant(ana.client, plant.id);

    await expect(deletePlant(bor.client, plant.id)).rejects.toEqual(new PlantError('plant_not_found'));
  });
});

describe("a Member cannot touch another Household's Plants", () => {
  async function flatAndCottage() {
    const flat = await flatWithTwoMembers();
    const plant = await createPlant(flat.ana.client, {
      ...monstera,
      roomId: flat.living.id,
      lastWateredAt: new Date().toISOString(),
    });
    const cyril = await signInAsNewPerson();
    await createHousehold(cyril.client, 'Cottage');
    const shed = await createRoom(cyril.client, 'Shed');
    return { ...flat, plant, cyril, shed };
  }

  it('cannot see, edit, delete or water them', async () => {
    const { ana, cyril, shed, plant } = await flatAndCottage();

    expect(await listPlants(cyril.client)).toEqual([]);
    expect((await cyril.client.from('waterings').select('id')).data).toEqual([]);
    await expect(
      updatePlant(cyril.client, plant.id, { ...monstera, roomId: shed.id, name: 'Mine' }),
    ).rejects.toEqual(new PlantError('plant_not_found'));
    await expect(deletePlant(cyril.client, plant.id)).rejects.toEqual(new PlantError('plant_not_found'));
    // Straight at the API, as a hostile client would.
    const watered = await cyril.client
      .from('waterings')
      .insert({ plant_id: plant.id, member_id: cyril.id });
    expect(watered.error).not.toBeNull();

    expect(await listPlants(ana.client)).toEqual([plant]);
  });

  it("cannot add a Plant to, or move one into, another Household's Room", async () => {
    const { ana, living, cyril, shed } = await flatAndCottage();
    const own = await createPlant(cyril.client, {
      ...monstera,
      roomId: shed.id,
      lastWateredAt: new Date().toISOString(),
    });

    await expect(
      createPlant(cyril.client, {
        ...monstera,
        roomId: living.id,
        lastWateredAt: new Date().toISOString(),
      }),
    ).rejects.toEqual(new PlantError('room_not_found'));
    await expect(
      updatePlant(cyril.client, own.id, { ...monstera, roomId: living.id }),
    ).rejects.toEqual(new PlantError('room_not_found'));

    expect(await listPlants(ana.client)).toHaveLength(1);
    expect(await listPlants(cyril.client)).toEqual([own]);
  });

  it('cannot credit a Watering to another Member', async () => {
    const { ana, bor, plant } = await flatAndCottage();

    const forged = await bor.client
      .from('waterings')
      .insert({ plant_id: plant.id, member_id: ana.id });

    expect(forged.error).not.toBeNull();
  });
});
