import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold, leaveHousehold } from '../../src/data/households.ts';
import {
  areMyRemindersPaused,
  listMyMutedPlantIds,
  MuteError,
  setPlantMuted,
  setRemindersPaused,
} from '../../src/data/mutes.ts';
import { createPlant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

async function flatWithAFern() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const living = await createRoom(ana.client, 'Living room');
  const fern = await createPlant(ana.client, {
    roomId: living.id,
    name: 'Fern',
    description: '',
    summerIntervalDays: 3,
    winterIntervalDays: 6,
    lastWateredAt: '2026-10-10T10:00:00Z',
  });
  return { ana, bor, fern };
}

describe('Muting a Plant', () => {
  it('Mutes it for that Member only', async () => {
    const { ana, bor, fern } = await flatWithAFern();

    await setPlantMuted(bor.client, fern.id, true);

    expect(await listMyMutedPlantIds(bor.client)).toEqual([fern.id]);
    expect(await listMyMutedPlantIds(ana.client)).toEqual([]);
  });

  it('can be undone, and doing either twice is harmless', async () => {
    const { bor, fern } = await flatWithAFern();

    await setPlantMuted(bor.client, fern.id, true);
    await setPlantMuted(bor.client, fern.id, true);
    expect(await listMyMutedPlantIds(bor.client)).toEqual([fern.id]);

    await setPlantMuted(bor.client, fern.id, false);
    await setPlantMuted(bor.client, fern.id, false);
    expect(await listMyMutedPlantIds(bor.client)).toEqual([]);
  });

  it('cannot be done to another Household’s Plant', async () => {
    const { fern } = await flatWithAFern();
    const cene = await signInAsNewPerson();
    await createHousehold(cene.client, 'House');

    await expect(setPlantMuted(cene.client, fern.id, true)).rejects.toEqual(new MuteError('plant_not_found'));
    expect(await listMyMutedPlantIds(cene.client)).toEqual([]);
  });

  it('cannot be undone by another Member', async () => {
    const { ana, bor, fern } = await flatWithAFern();
    await setPlantMuted(bor.client, fern.id, true);

    // Ana unmuting the Fern only touches her own Mutes.
    await setPlantMuted(ana.client, fern.id, false);

    expect(await listMyMutedPlantIds(bor.client)).toEqual([fern.id]);
  });

  it('is forgotten when the Member leaves the Household', async () => {
    const { bor, fern } = await flatWithAFern();
    await setPlantMuted(bor.client, fern.id, true);

    await leaveHousehold(bor.client);

    expect(await listMyMutedPlantIds(bor.client)).toEqual([]);
  });
});

describe('Pausing Reminders', () => {
  it('is off for a new Member', async () => {
    const { bor } = await flatWithAFern();
    expect(await areMyRemindersPaused(bor.client)).toBe(false);
  });

  it('pauses and resumes only that Member’s Reminders', async () => {
    const { ana, bor } = await flatWithAFern();

    await setRemindersPaused(bor.client, true);
    expect(await areMyRemindersPaused(bor.client)).toBe(true);
    expect(await areMyRemindersPaused(ana.client)).toBe(false);

    await setRemindersPaused(bor.client, false);
    expect(await areMyRemindersPaused(bor.client)).toBe(false);
  });

  it('needs a Household', async () => {
    const dan = await signInAsNewPerson();
    await expect(setRemindersPaused(dan.client, true)).rejects.toEqual(new MuteError('not_in_household'));
  });
});
