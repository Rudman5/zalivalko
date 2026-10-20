import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createRoom, deleteRoom, listRooms, renameRoom, RoomError } from '../../src/data/rooms.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

// Ana created the Household and Bor joined it, so neither is special when managing Rooms.
async function flatWithTwoMembers() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  return { ana, bor, flat };
}

describe('creating a Room', () => {
  it('adds it to the Household, where every Member sees it', async () => {
    const { ana, bor } = await flatWithTwoMembers();

    const balcony = await createRoom(bor.client, '  Balcony ');
    const living = await createRoom(ana.client, 'Living room');

    expect(balcony.name).toBe('Balcony');
    expect(await listRooms(ana.client)).toEqual([balcony, living]);
    expect(await listRooms(bor.client)).toEqual([balcony, living]);
  });

  it('refuses a blank or overlong name', async () => {
    const { ana } = await flatWithTwoMembers();

    await expect(createRoom(ana.client, '   ')).rejects.toEqual(new RoomError('room_name_invalid'));
    await expect(createRoom(ana.client, 'x'.repeat(61))).rejects.toEqual(
      new RoomError('room_name_invalid'),
    );
    expect(await listRooms(ana.client)).toEqual([]);
  });
});

describe('renaming a Room', () => {
  it('lets any Member rename it, not just the one who created it', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    const room = await createRoom(ana.client, 'Livng room');

    const renamed = await renameRoom(bor.client, room.id, ' Living room ');

    expect(renamed).toEqual({ id: room.id, name: 'Living room' });
    expect(await listRooms(ana.client)).toEqual([renamed]);
  });

  it('refuses a blank name and keeps the old one', async () => {
    const { ana } = await flatWithTwoMembers();
    const room = await createRoom(ana.client, 'Balcony');

    await expect(renameRoom(ana.client, room.id, '')).rejects.toEqual(
      new RoomError('room_name_invalid'),
    );
    expect(await listRooms(ana.client)).toEqual([room]);
  });
});

describe('deleting a Room', () => {
  it('lets any Member delete an empty Room', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    const balcony = await createRoom(ana.client, 'Balcony');
    const living = await createRoom(ana.client, 'Living room');

    await deleteRoom(bor.client, balcony.id);

    expect(await listRooms(ana.client)).toEqual([living]);
  });

  it('says so when the Room is already gone', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    const balcony = await createRoom(ana.client, 'Balcony');
    await deleteRoom(ana.client, balcony.id);

    await expect(deleteRoom(bor.client, balcony.id)).rejects.toEqual(new RoomError('room_not_found'));
  });

  // Plants arrive in ticket 05, with plants.room_id referencing rooms (on delete no action),
  // which is what blocks the delete. Unskip then, seeding the Plants with createPlant.
  it.skip('refuses while the Room still has Plants, saying how many', async () => {
    const { ana, flat } = await flatWithTwoMembers();
    const balcony = await createRoom(ana.client, 'Balcony');
    const untyped = admin as unknown as SupabaseClient;
    const { error } = await untyped.from('plants').insert([
      { household_id: flat.id, room_id: balcony.id, name: 'Basil' },
      { household_id: flat.id, room_id: balcony.id, name: 'Rosemary' },
    ]);
    if (error) throw error;

    const refusal = await deleteRoom(ana.client, balcony.id).catch((e: unknown) => e);

    expect(refusal).toBeInstanceOf(RoomError);
    expect(refusal).toMatchObject({ reason: 'room_has_plants', plantCount: 2 });
    expect(await listRooms(ana.client)).toEqual([balcony]);
  });
});

describe("a Member cannot touch another Household's Rooms", () => {
  it('cannot see, rename, delete or add to them', async () => {
    const { ana, flat } = await flatWithTwoMembers();
    const balcony = await createRoom(ana.client, 'Balcony');
    const cyril = await signInAsNewPerson();
    await createHousehold(cyril.client, 'Cottage');

    expect(await listRooms(cyril.client)).toEqual([]);
    await expect(renameRoom(cyril.client, balcony.id, 'Mine')).rejects.toEqual(
      new RoomError('room_not_found'),
    );
    await expect(deleteRoom(cyril.client, balcony.id)).rejects.toEqual(new RoomError('room_not_found'));
    // Straight at the API, as a hostile client would.
    const inserted = await cyril.client.from('rooms').insert({ name: 'Sneaky', household_id: flat.id });
    expect(inserted.error).not.toBeNull();

    expect(await listRooms(ana.client)).toEqual([balcony]);
  });

  it('cannot move their own Room into another Household', async () => {
    const { ana, flat } = await flatWithTwoMembers();
    const cyril = await signInAsNewPerson();
    await createHousehold(cyril.client, 'Cottage');
    const shed = await createRoom(cyril.client, 'Shed');

    const moved = await cyril.client.from('rooms').update({ household_id: flat.id }).eq('id', shed.id);

    expect(moved.error).not.toBeNull();
    expect(await listRooms(ana.client)).toEqual([]);
    expect(await listRooms(cyril.client)).toEqual([shed]);
  });

  it('shows nothing to, and accepts nothing from, a person without a Household', async () => {
    const { ana } = await flatWithTwoMembers();
    const balcony = await createRoom(ana.client, 'Balcony');
    const loner = await signInAsNewPerson();

    expect(await listRooms(loner.client)).toEqual([]);
    await expect(createRoom(loner.client, 'Shed')).rejects.toThrow();
    expect(await listRooms(ana.client)).toEqual([balcony]);
  });
});
