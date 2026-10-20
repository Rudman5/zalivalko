import { beforeEach, describe, expect, it } from 'vitest';

import {
  createHousehold,
  formatInviteCode,
  getMyHousehold,
  HouseholdError,
  joinHousehold,
} from '../../src/data/households.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

describe('creating a Household', () => {
  it('makes the creator its first Member and gives it an 8-character invite code', async () => {
    const ana = await signInAsNewPerson();

    const created = await createHousehold(ana.client, '  Flat on Trubarjeva  ');

    expect(created.name).toBe('Flat on Trubarjeva');
    expect(created.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const mine = await getMyHousehold(ana.client);
    expect(mine?.household).toEqual(created);
    expect(mine?.members.map((m) => m.id)).toEqual([ana.id]);
  });

  it('refuses a blank name', async () => {
    const ana = await signInAsNewPerson();

    await expect(createHousehold(ana.client, '   ')).rejects.toEqual(
      new HouseholdError('household_name_invalid'),
    );
    expect(await getMyHousehold(ana.client)).toBeNull();
  });
});

describe('joining a Household by invite code', () => {
  it('makes the person a Member, who then sees the Household and every Member', async () => {
    const ana = await signInAsNewPerson();
    const household = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();

    // Typed by hand as Settings shows it, grouped with a dash, but in lower case.
    const typed = formatInviteCode(household.inviteCode).toLowerCase();
    expect(typed).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
    const joined = await joinHousehold(bor.client, typed);

    expect(joined).toEqual(household);
    const seenByBor = await getMyHousehold(bor.client);
    expect(seenByBor?.household).toEqual(household);
    expect(seenByBor?.members.map((m) => m.id)).toEqual([ana.id, bor.id]);
    const seenByAna = await getMyHousehold(ana.client);
    expect(seenByAna?.members.map((m) => m.id)).toEqual([ana.id, bor.id]);
  });

  it('refuses a code that matches no Household, leaving the person without one', async () => {
    const ana = await signInAsNewPerson();
    const household = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    const wrongCode = household.inviteCode === 'AAAAAAAA' ? 'BBBBBBBB' : 'AAAAAAAA';

    await expect(joinHousehold(bor.client, wrongCode)).rejects.toEqual(
      new HouseholdError('invalid_invite_code'),
    );
    await expect(joinHousehold(bor.client, '')).rejects.toEqual(
      new HouseholdError('invalid_invite_code'),
    );
    expect(await getMyHousehold(bor.client)).toBeNull();
  });

  it('accepts the invite code without the dash too', async () => {
    const ana = await signInAsNewPerson();
    const household = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();

    expect(await joinHousehold(bor.client, household.inviteCode.toLowerCase())).toEqual(household);
  });
});

describe('limiting wrong invite codes', () => {
  it('refuses a 6th try within an hour, even with the right code, without affecting anyone else', async () => {
    const ana = await signInAsNewPerson();
    const household = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    const cid = await signInAsNewPerson();
    const wrongCode = household.inviteCode === 'AAAAAAAA' ? 'BBBBBBBB' : 'AAAAAAAA';

    for (let i = 0; i < 5; i++) {
      await expect(joinHousehold(bor.client, wrongCode)).rejects.toEqual(
        new HouseholdError('invalid_invite_code'),
      );
    }
    await expect(joinHousehold(bor.client, household.inviteCode)).rejects.toEqual(
      new HouseholdError('too_many_attempts'),
    );
    expect(await getMyHousehold(bor.client)).toBeNull();

    // Cid has no wrong tries of his own, so Bor's don't hold him back.
    expect(await joinHousehold(cid.client, household.inviteCode)).toEqual(household);
    // And Cid joining doesn't lift Bor's limit.
    await expect(joinHousehold(bor.client, household.inviteCode)).rejects.toEqual(
      new HouseholdError('too_many_attempts'),
    );
  });
});

describe('belonging to exactly one Household', () => {
  it('stops a Member from creating or joining another Household', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    const cottage = await createHousehold(bor.client, 'Cottage');

    await expect(createHousehold(ana.client, 'Second flat')).rejects.toEqual(
      new HouseholdError('already_in_household'),
    );
    await expect(joinHousehold(ana.client, cottage.inviteCode)).rejects.toEqual(
      new HouseholdError('already_in_household'),
    );
    await expect(joinHousehold(ana.client, flat.inviteCode)).rejects.toEqual(
      new HouseholdError('already_in_household'),
    );
    const mine = await getMyHousehold(ana.client);
    expect(mine?.household).toEqual(flat);
    expect(mine?.members.map((m) => m.id)).toEqual([ana.id]);
  });
});
