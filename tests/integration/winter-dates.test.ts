import { beforeEach, describe, expect, it } from 'vitest';

import {
  createHousehold,
  getMyHousehold,
  HouseholdError,
  joinHousehold,
  setWinter,
} from '../../src/data/households.ts';
import { DEFAULT_WINTER } from '../../src/watering-rules/index.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

const longWinter = { start: { month: 10, day: 15 }, end: { month: 3, day: 15 } };

describe("a Household's Winter dates", () => {
  it('start as 1 November to 28 February', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');

    expect(flat.winter).toEqual(DEFAULT_WINTER);
    expect((await getMyHousehold(ana.client))?.household.winter).toEqual(DEFAULT_WINTER);
  });

  it('can be changed by any Member, and every Member sees the change', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    await joinHousehold(bor.client, flat.inviteCode);

    expect(await setWinter(bor.client, longWinter)).toEqual(longWinter);

    expect((await getMyHousehold(ana.client))?.household.winter).toEqual(longWinter);
    expect((await getMyHousehold(bor.client))?.household.winter).toEqual(longWinter);
  });

  it("belong to one Household: changing them leaves other Households' Winter alone", async () => {
    const ana = await signInAsNewPerson();
    await createHousehold(ana.client, 'Flat');
    const cene = await signInAsNewPerson();
    await createHousehold(cene.client, 'Cottage');

    await setWinter(ana.client, longWinter);

    expect((await getMyHousehold(cene.client))?.household.winter).toEqual(DEFAULT_WINTER);
  });

  it.each([
    ['30 February', { start: { month: 2, day: 30 }, end: { month: 3, day: 1 } }],
    ['31 April', { start: { month: 11, day: 1 }, end: { month: 4, day: 31 } }],
    ['month 13', { start: { month: 13, day: 1 }, end: { month: 2, day: 28 } }],
  ])('refuses a day that does not exist (%s)', async (_, winter) => {
    const ana = await signInAsNewPerson();
    await createHousehold(ana.client, 'Flat');

    await expect(setWinter(ana.client, winter)).rejects.toEqual(new HouseholdError('winter_dates_invalid'));
    expect((await getMyHousehold(ana.client))?.household.winter).toEqual(DEFAULT_WINTER);
  });

  it('accepts 29 February as a Winter end', async () => {
    const ana = await signInAsNewPerson();
    await createHousehold(ana.client, 'Flat');
    const leapWinter = { start: { month: 11, day: 1 }, end: { month: 2, day: 29 } };

    expect(await setWinter(ana.client, leapWinter)).toEqual(leapWinter);
  });

  it('cannot be changed by someone without a Household', async () => {
    const ana = await signInAsNewPerson();

    await expect(setWinter(ana.client, longWinter)).rejects.toEqual(new HouseholdError('not_in_household'));
  });
});
