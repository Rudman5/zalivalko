import { beforeEach, describe, expect, it } from 'vitest';

import {
  createHousehold,
  getMyHousehold,
  HouseholdError,
  householdOfPlant,
  joinHousehold,
  leaveHousehold,
  listMyHouseholds,
  removeMember,
  switchHousehold,
} from '../../src/data/households.ts';
import { areMyRemindersPaused, listMyMutedPlantIds, setPlantMuted, setRemindersPaused } from '../../src/data/mutes.ts';
import { createPlant, getPlant, listPlants, PlantError } from '../../src/data/plants.ts';
import {
  getMyReminderSettings,
  getMyReminderStyle,
  listMyDevices,
  registerDevice,
  setMyReminderSettings,
  setMyReminderStyle,
} from '../../src/data/reminders.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { listWaterings, waterPlant } from '../../src/data/waterings.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

type Person = Awaited<ReturnType<typeof signInAsNewPerson>>;

async function addPlant(person: Person, name: string) {
  const room = await createRoom(person.client, `${name}'s room`);
  return createPlant(person.client, {
    roomId: room.id,
    name,
    description: '',
    intervals: { summer: 3, winter: 6 },
    lastWateredAt: '2026-10-10T10:00:00Z',
  });
}

/** Ana in her Flat (with a Fern), then also in Bor's Cottage (with a Cactus), which is open. */
async function anaInTwoHouseholds() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const fern = await addPlant(ana, 'Fern');
  const bor = await signInAsNewPerson();
  const cottage = await createHousehold(bor.client, 'Cottage');
  const cactus = await addPlant(bor, 'Cactus');
  await joinHousehold(ana.client, cottage.inviteCode);
  return { ana, flat, fern, bor, cottage, cactus };
}

describe('belonging to several Households', () => {
  it('opens a Household when joining it, and lists every Household with the open one marked', async () => {
    const { ana, flat, cottage, cactus } = await anaInTwoHouseholds();

    expect((await getMyHousehold(ana.client))?.household.id).toBe(cottage.id);
    expect((await listPlants(ana.client)).map((p) => p.id)).toEqual([cactus.id]);
    expect(await listMyHouseholds(ana.client)).toEqual([
      { id: cottage.id, name: 'Cottage', open: true },
      { id: flat.id, name: 'Flat', open: false },
    ]);
  });

  it('opens a Household when creating another', async () => {
    const ana = await signInAsNewPerson();
    await createHousehold(ana.client, 'Flat');

    const office = await createHousehold(ana.client, 'Office');

    expect((await getMyHousehold(ana.client))?.household.id).toBe(office.id);
    expect((await listMyHouseholds(ana.client)).map((h) => h.name)).toEqual(['Flat', 'Office']);
  });

  it('shows only the open Household: switching shows the other one, its Plants and its Members', async () => {
    const { ana, flat, fern, cactus } = await anaInTwoHouseholds();

    await switchHousehold(ana.client, flat.id);

    const mine = await getMyHousehold(ana.client);
    expect(mine?.household.id).toBe(flat.id);
    expect(mine?.members.map((m) => m.id)).toEqual([ana.id]);
    expect((await listPlants(ana.client)).map((p) => p.id)).toEqual([fern.id]);
    await expect(getPlant(ana.client, cactus.id)).rejects.toEqual(new PlantError('plant_not_found'));
    expect((await listMyHouseholds(ana.client)).find((h) => h.open)?.id).toBe(flat.id);
  });

  it("refuses to open a Household the person doesn't belong to", async () => {
    const { ana } = await anaInTwoHouseholds();
    const cene = await signInAsNewPerson();
    const barn = await createHousehold(cene.client, 'Barn');

    await expect(switchHousehold(ana.client, barn.id)).rejects.toEqual(new HouseholdError('not_a_member'));
    expect((await getMyHousehold(ana.client))?.household.name).toBe('Cottage');
  });

  it('refuses joining a Household the person already belongs to', async () => {
    const { ana, flat } = await anaInTwoHouseholds();

    await expect(joinHousehold(ana.client, flat.inviteCode)).rejects.toEqual(
      new HouseholdError('already_in_household'),
    );
    expect(await listMyHouseholds(ana.client)).toHaveLength(2);
  });
});

describe('Plants of a Household that is not open', () => {
  it("records a Reminder's Watered for them, and says which Household they're in", async () => {
    const { ana, flat, fern, cottage } = await anaInTwoHouseholds();

    expect(await householdOfPlant(ana.client, fern.id)).toBe(flat.id);
    await waterPlant(ana.client, fern.id, { id: crypto.randomUUID(), wateredAt: new Date().toISOString() });

    await switchHousehold(ana.client, flat.id);
    const [latest] = await listWaterings(ana.client, fern.id);
    expect(latest.memberId).toBe(ana.id);
    expect((await getMyHousehold(ana.client))?.household.id).not.toBe(cottage.id);
  });

  it("knows nothing of a Plant in someone else's Household", async () => {
    const { ana } = await anaInTwoHouseholds();
    const cene = await signInAsNewPerson();
    await createHousehold(cene.client, 'Barn');
    const hay = await addPlant(cene, 'Hay');

    expect(await householdOfPlant(ana.client, hay.id)).toBeNull();
    await expect(
      waterPlant(ana.client, hay.id, { id: crypto.randomUUID(), wateredAt: new Date().toISOString() }),
    ).rejects.toMatchObject({ reason: 'plant_not_found' });
  });
});

describe('Reminder settings of a person in several Households', () => {
  it('are the same in every Household, and a newly joined one starts with them', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');
    await setMyReminderSettings(ana.client, { reminderTime: '07:30', timeZone: 'Europe/Ljubljana' });
    await setMyReminderStyle(ana.client, 'digest');
    await setRemindersPaused(ana.client, true);
    const bor = await signInAsNewPerson();
    const cottage = await createHousehold(bor.client, 'Cottage');

    await joinHousehold(ana.client, cottage.inviteCode);

    expect(await getMyReminderSettings(ana.client)).toEqual({ reminderTime: '07:30', timeZone: 'Europe/Ljubljana' });
    expect(await getMyReminderStyle(ana.client)).toBe('digest');
    expect(await areMyRemindersPaused(ana.client)).toBe(true);

    await setMyReminderSettings(ana.client, { reminderTime: '20:00' });
    await switchHousehold(ana.client, flat.id);
    expect((await getMyReminderSettings(ana.client))?.reminderTime).toBe('20:00');
  });

  it("puts the person in each of their Households' Reminder plans, with one pause and set of Mutes", async () => {
    const { ana, flat, fern, cottage, cactus } = await anaInTwoHouseholds();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await setPlantMuted(ana.client, cactus.id, true);

    // Only the Reminder job (the secret key) can call these.
    const { data: state, error } = await admin.rpc('reminder_job_state', { now: new Date().toISOString() });
    if (error) throw error;
    const households = new Map(state.map((row) => [row.household_id, row]));
    for (const [household, plant] of [
      [flat.id, fern.id],
      [cottage.id, cactus.id],
    ]) {
      const row = households.get(household);
      expect((row?.members as { id: string }[]).map((m) => m.id)).toContain(ana.id);
      expect((row?.plants as { id: string }[]).map((p) => p.id)).toEqual([plant]);
    }
    const { data: mutes, error: mutesError } = await admin.rpc('reminder_job_mutes');
    if (mutesError) throw mutesError;
    expect(mutes.filter((m) => m.member_id === ana.id)).toEqual([
      { member_id: ana.id, paused: false, muted_plant_ids: [cactus.id] },
    ]);
  });
});

describe('leaving one of several Households', () => {
  it('opens the one joined most recently of those left, keeping devices and the other Mutes', async () => {
    const { ana, flat, fern, cactus } = await anaInTwoHouseholds();
    const cene = await signInAsNewPerson();
    const barn = await createHousehold(cene.client, 'Barn');
    await joinHousehold(ana.client, barn.inviteCode);
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await switchHousehold(ana.client, flat.id);
    await setPlantMuted(ana.client, fern.id, true);
    await switchHousehold(ana.client, (await listMyHouseholds(ana.client)).find((h) => h.name === 'Cottage')!.id);
    await setPlantMuted(ana.client, cactus.id, true);

    await leaveHousehold(ana.client);

    expect((await getMyHousehold(ana.client))?.household.id).toBe(barn.id);
    expect((await listMyHouseholds(ana.client)).map((h) => h.name)).toEqual(['Barn', 'Flat']);
    expect(await listMyDevices(ana.client)).toHaveLength(1);
    expect(await listMyMutedPlantIds(ana.client)).toEqual([fern.id]);
  });

  it('removes the devices once the person is in no Household', async () => {
    const { ana } = await anaInTwoHouseholds();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });

    await leaveHousehold(ana.client);
    expect(await listMyDevices(ana.client)).toHaveLength(1);
    await leaveHousehold(ana.client, { deleteHousehold: true });

    expect(await getMyHousehold(ana.client)).toBeNull();
    expect(await listMyDevices(ana.client)).toEqual([]);
  });
});

describe('removing a Member', () => {
  it('works on the open Household only, even for the creator of several', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    await joinHousehold(bor.client, flat.inviteCode);
    await createHousehold(ana.client, 'Office');

    await expect(removeMember(ana.client, bor.id)).rejects.toEqual(new HouseholdError('not_a_member'));
    await switchHousehold(ana.client, flat.id);
    await removeMember(ana.client, bor.id);

    expect((await getMyHousehold(ana.client))?.members.map((m) => m.id)).toEqual([ana.id]);
    expect(await getMyHousehold(bor.client)).toBeNull();
  });
});
