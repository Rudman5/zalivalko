import { beforeEach, describe, expect, it } from 'vitest';

import {
  createHousehold,
  getMyHousehold,
  HouseholdError,
  joinHousehold,
  leaveHousehold,
  removeMember,
} from '../../src/data/households.ts';
import { createPlant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

// Ana creates the Flat; Bor and Cene join it.
async function flatOfThree() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const cene = await signInAsNewPerson();
  await joinHousehold(cene.client, flat.inviteCode);
  return { ana, flat, bor, cene };
}

async function memberIds(client: Parameters<typeof getMyHousehold>[0]) {
  return (await getMyHousehold(client))?.members.map((m) => m.id);
}

describe('leaving a Household', () => {
  it('takes the Member out, leaving the others in the Household', async () => {
    const { ana, flat, bor, cene } = await flatOfThree();

    const result = await leaveHousehold(bor.client);

    expect(result).toEqual({ householdDeleted: false });
    expect(await getMyHousehold(bor.client)).toBeNull();
    expect(await memberIds(ana.client)).toEqual([ana.id, cene.id]);
    expect((await getMyHousehold(cene.client))?.household).toEqual(flat);
  });

  it('lets the creator leave too, and the person who left can join another Household', async () => {
    const { ana, bor, cene } = await flatOfThree();
    const dan = await signInAsNewPerson();
    const cottage = await createHousehold(dan.client, 'Cottage');

    await leaveHousehold(ana.client);
    await joinHousehold(ana.client, cottage.inviteCode);

    expect((await getMyHousehold(ana.client))?.household).toEqual(cottage);
    expect(await memberIds(bor.client)).toEqual([bor.id, cene.id]);
  });

  it('refuses when the person has no Household', async () => {
    const loner = await signInAsNewPerson();

    await expect(leaveHousehold(loner.client)).rejects.toEqual(new HouseholdError('not_in_household'));
  });
});

describe('removing a Member', () => {
  it("lets the creator remove a Member, who loses access to the Household", async () => {
    const { ana, bor, cene } = await flatOfThree();

    await removeMember(ana.client, bor.id);

    expect(await getMyHousehold(bor.client)).toBeNull();
    expect(await memberIds(ana.client)).toEqual([ana.id, cene.id]);
    expect(await memberIds(cene.client)).toEqual([ana.id, cene.id]);
  });

  it('refuses a Member who is not the creator', async () => {
    const { ana, bor, cene } = await flatOfThree();

    await expect(removeMember(bor.client, cene.id)).rejects.toEqual(
      new HouseholdError('not_household_creator'),
    );
    await expect(removeMember(bor.client, ana.id)).rejects.toEqual(
      new HouseholdError('not_household_creator'),
    );
    expect(await memberIds(ana.client)).toEqual([ana.id, bor.id, cene.id]);
  });

  it("refuses to remove someone from another Household", async () => {
    const { ana } = await flatOfThree();
    const dan = await signInAsNewPerson();
    const cottage = await createHousehold(dan.client, 'Cottage');
    const eva = await signInAsNewPerson();
    await joinHousehold(eva.client, cottage.inviteCode);

    await expect(removeMember(ana.client, eva.id)).rejects.toEqual(
      new HouseholdError('not_a_member'),
    );
    expect(await memberIds(dan.client)).toEqual([dan.id, eva.id]);
  });

  it('refuses the creator removing themselves; they leave instead', async () => {
    const { ana, bor, cene } = await flatOfThree();

    await expect(removeMember(ana.client, ana.id)).rejects.toEqual(
      new HouseholdError('cannot_remove_yourself'),
    );
    expect(await memberIds(bor.client)).toEqual([ana.id, bor.id, cene.id]);
  });

});

describe('the creator leaving', () => {
  it('passes the creator role to the Member who joined longest ago, who can then remove Members', async () => {
    const { ana, flat, bor, cene } = await flatOfThree();

    await leaveHousehold(ana.client);

    expect((await getMyHousehold(cene.client))?.household.creatorId).toBe(bor.id);
    await removeMember(bor.client, cene.id);
    expect(await getMyHousehold(cene.client)).toBeNull();
    expect(await memberIds(bor.client)).toEqual([bor.id]);
    expect((await getMyHousehold(bor.client))?.household.id).toBe(flat.id);
  });

  it('still refuses removing for the other Members, including the old creator if they rejoin', async () => {
    const { ana, flat, bor, cene } = await flatOfThree();
    await leaveHousehold(ana.client);
    await joinHousehold(ana.client, flat.inviteCode);

    await expect(removeMember(cene.client, bor.id)).rejects.toEqual(
      new HouseholdError('not_household_creator'),
    );
    await expect(removeMember(ana.client, bor.id)).rejects.toEqual(
      new HouseholdError('not_household_creator'),
    );
    expect(await memberIds(cene.client)).toEqual([bor.id, cene.id, ana.id]);
  });

  it('breaks a tie between Members who joined at the same moment by the lower Member id', async () => {
    const { ana, flat, bor, cene } = await flatOfThree();
    // Joining at exactly the same moment cannot be arranged through the app, so set it directly.
    const { error } = await admin
      .from('members')
      .update({ joined_at: '2026-01-01T00:00:00Z' })
      .in('user_id', [bor.id, cene.id]);
    if (error) throw error;

    await leaveHousehold(ana.client);

    const expected = [bor.id, cene.id].sort()[0];
    expect((await getMyHousehold(bor.client))?.household.creatorId).toBe(expected);
    expect((await getMyHousehold(bor.client))?.household.id).toBe(flat.id);
  });

  it('leaves a Member who is not the creator without changing the creator', async () => {
    const { ana, bor, cene } = await flatOfThree();

    await leaveHousehold(bor.client);

    expect((await getMyHousehold(cene.client))?.household.creatorId).toBe(ana.id);
  });
});

describe('the last Member leaving', () => {
  // The secret key puts a photo straight where Plant photos live, without a Plant row.
  async function seedPhoto(householdId: string): Promise<string> {
    const path = `${householdId}/${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`;
    const { error } = await admin.storage
      .from('plant-photos')
      .upload(path, new Uint8Array([0xff, 0xd8, 0xff]), { contentType: 'image/jpeg' });
    if (error) throw error;
    return path;
  }

  it('is refused without confirming that the Household will be deleted', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');

    await expect(leaveHousehold(ana.client)).rejects.toEqual(
      new HouseholdError('household_would_be_deleted'),
    );
    expect((await getMyHousehold(ana.client))?.household).toEqual(flat);
  });

  it('deletes the Household with its Rooms, Plants and photos once confirmed', async () => {
    const ana = await signInAsNewPerson();
    const flat = await createHousehold(ana.client, 'Flat');
    const bor = await signInAsNewPerson();
    await joinHousehold(bor.client, flat.inviteCode);
    const balcony = await createRoom(ana.client, 'Balcony');
    await createPlant(bor.client, {
      roomId: balcony.id,
      name: 'Basil',
      description: '',
      summerIntervalDays: 3,
      winterIntervalDays: 6,
      lastWateredAt: new Date().toISOString(),
    });
    const photo = await seedPhoto(flat.id);
    const dan = await signInAsNewPerson();
    const cottage = await createHousehold(dan.client, 'Cottage');
    const cottagePhoto = await seedPhoto(cottage.id);
    await leaveHousehold(bor.client);

    const result = await leaveHousehold(ana.client, { deleteHousehold: true });

    expect(result).toEqual({ householdDeleted: true });
    expect(await getMyHousehold(ana.client)).toBeNull();
    // Rooms and Plants of a deleted Household are invisible to everyone, so check them directly.
    expect((await admin.from('plants').select('id').eq('household_id', flat.id)).data).toEqual([]);
    expect((await admin.from('rooms').select('id').eq('household_id', flat.id)).data).toEqual([]);
    // Nobody can join it any more: its invite code no longer exists.
    const eva = await signInAsNewPerson();
    await expect(joinHousehold(eva.client, flat.inviteCode)).rejects.toEqual(
      new HouseholdError('invalid_invite_code'),
    );
    // No Member can see Storage objects of a deleted Household, so check them directly.
    expect((await admin.storage.from('plant-photos').download(photo)).error).not.toBeNull();
    expect((await admin.storage.from('plant-photos').download(cottagePhoto)).error).toBeNull();
    expect((await getMyHousehold(dan.client))?.household).toEqual(cottage);
  });

  it('only leaves when other Members remain, even if deletion was confirmed', async () => {
    const { ana, flat, bor, cene } = await flatOfThree();
    const photo = await seedPhoto(flat.id);

    const result = await leaveHousehold(bor.client, { deleteHousehold: true });

    expect(result).toEqual({ householdDeleted: false });
    expect(await memberIds(cene.client)).toEqual([ana.id, cene.id]);
    expect((await admin.storage.from('plant-photos').download(photo)).error).toBeNull();
  });
});
