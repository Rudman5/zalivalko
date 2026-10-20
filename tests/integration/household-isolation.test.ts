import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, getMyHousehold } from '../../src/data/households.ts';
import { newAppClient, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

// Ana and Bor are Members of different Households. Bor goes straight at the API, as a
// hostile client would, rather than through the app's data access layer.
async function twoHouseholds() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  const cottage = await createHousehold(bor.client, 'Cottage');
  return { ana, flat, bor, cottage };
}

describe("a Member cannot read another Household's data", () => {
  it("sees only their own Household and its Members, even when asking for the other's", async () => {
    const { flat, bor, cottage } = await twoHouseholds();

    const households = await bor.client.from('households').select('id');
    expect(households.data).toEqual([{ id: cottage.id }]);
    const members = await bor.client.from('members').select('user_id');
    expect(members.data).toEqual([{ user_id: bor.id }]);

    const asked = await bor.client.from('households').select('id').eq('id', flat.id);
    expect(asked.data).toEqual([]);
    const askedMembers = await bor.client.from('members').select('user_id').eq('household_id', flat.id);
    expect(askedMembers.data).toEqual([]);
  });

  it('shows nothing to a signed-in person without a Household, or to anyone signed out', async () => {
    await twoHouseholds();
    const loner = await signInAsNewPerson();

    expect((await loner.client.from('households').select('id')).data).toEqual([]);
    expect((await loner.client.from('members').select('user_id')).data).toEqual([]);

    const signedOut = newAppClient();
    expect((await signedOut.from('households').select('id')).data ?? []).toEqual([]);
    expect((await signedOut.from('members').select('user_id')).data ?? []).toEqual([]);
  });
});

describe("a Member cannot write another Household's data", () => {
  it("cannot rename the other Household", async () => {
    const { ana, flat, bor } = await twoHouseholds();

    await bor.client.from('households').update({ name: 'Taken over' }).eq('id', flat.id);

    expect((await getMyHousehold(ana.client))?.household.name).toBe('Flat');
  });

  it('cannot add themselves to the other Household, directly or by moving their membership', async () => {
    const { ana, flat, bor } = await twoHouseholds();

    const inserted = await bor.client
      .from('members')
      .insert({ user_id: bor.id, household_id: flat.id, email: 'bor@example.test' });
    expect(inserted.error).not.toBeNull();
    await bor.client.from('members').update({ household_id: flat.id }).eq('user_id', bor.id);

    expect((await getMyHousehold(ana.client))?.members.map((m) => m.id)).toEqual([ana.id]);
  });

  it("cannot remove the other Household's Members or delete the Household", async () => {
    const { ana, flat, bor } = await twoHouseholds();

    await bor.client.from('members').delete().eq('user_id', ana.id);
    await bor.client.from('households').delete().eq('id', flat.id);

    const seenByAna = await getMyHousehold(ana.client);
    expect(seenByAna?.household).toEqual(flat);
    expect(seenByAna?.members.map((m) => m.id)).toEqual([ana.id]);
  });

  it('cannot create a Household around the rules, by inserting it directly', async () => {
    const loner = await signInAsNewPerson();

    const inserted = await loner.client
      .from('households')
      .insert({ name: 'Sneaky', invite_code: 'ABCDEF' });

    expect(inserted.error).not.toBeNull();
    expect(await getMyHousehold(loner.client)).toBeNull();
  });
});
