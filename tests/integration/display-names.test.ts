import { beforeEach, describe, expect, it } from 'vitest';

import {
  createHousehold,
  getMyDisplayName,
  getMyHousehold,
  HouseholdError,
  joinHousehold,
  setMyDisplayName,
} from '../../src/data/households.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

describe('a Member display name', () => {
  it('is unset until the person chooses one, then can be changed', async () => {
    const ana = await signInAsNewPerson();
    expect(await getMyDisplayName(ana.client)).toBeNull();

    await setMyDisplayName(ana.client, '  Ana  ');
    expect(await getMyDisplayName(ana.client)).toBe('Ana');

    await setMyDisplayName(ana.client, 'Ana K.');
    expect(await getMyDisplayName(ana.client)).toBe('Ana K.');
  });

  it('refuses a blank or overly long name', async () => {
    const ana = await signInAsNewPerson();

    await expect(setMyDisplayName(ana.client, '   ')).rejects.toEqual(
      new HouseholdError('display_name_invalid'),
    );
    await expect(setMyDisplayName(ana.client, 'x'.repeat(41))).rejects.toEqual(
      new HouseholdError('display_name_invalid'),
    );
    expect(await getMyDisplayName(ana.client)).toBeNull();
  });

  it('appears in the Member list for every Member of the Household', async () => {
    const ana = await signInAsNewPerson();
    await setMyDisplayName(ana.client, 'Ana');
    const flat = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    await joinHousehold(bor.client, flat.inviteCode);

    const seenByAna = await getMyHousehold(ana.client);
    expect(seenByAna?.members.map((m) => [m.id, m.displayName])).toEqual([
      [ana.id, 'Ana'],
      [bor.id, null],
    ]);

    await setMyDisplayName(bor.client, 'Bor');
    const seenByBor = await getMyHousehold(bor.client);
    expect(seenByBor?.members.map((m) => m.displayName)).toEqual(['Ana', 'Bor']);
  });
});
