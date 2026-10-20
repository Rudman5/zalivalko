import type { Database } from './database.types.ts';
import type { Client } from './households.ts';

// Typed queries and mutations for the signed-in Member's Rooms. Row-level security limits
// every call to their own Household.

export type Room = {
  id: string;
  name: string;
};

/** Why a change to a Room was refused. */
export type RoomErrorReason = 'room_name_invalid' | 'room_not_found' | 'room_has_plants';

export class RoomError extends Error {
  constructor(
    readonly reason: RoomErrorReason,
    /** For 'room_has_plants': how many Plants must be moved or deleted first. */
    readonly plantCount?: number,
  ) {
    super(reason);
    this.name = 'RoomError';
  }
}

type PostgrestError = { code: string; message: string; details: string | null };

const CHECK_VIOLATION = '23514';
const NO_ROWS = 'PGRST116';

function fail(error: PostgrestError): never {
  if (error.code === CHECK_VIOLATION) throw new RoomError('room_name_invalid');
  if (error.code === NO_ROWS || error.message === 'room_not_found') throw new RoomError('room_not_found');
  if (error.message === 'room_has_plants') throw new RoomError('room_has_plants', Number(error.details));
  throw new Error(error.message);
}

type RoomRow = Database['public']['Tables']['rooms']['Row'];

function toRoom(row: Pick<RoomRow, 'id' | 'name'>): Room {
  return { id: row.id, name: row.name };
}

/** The Household's Rooms, oldest first. */
export async function listRooms(client: Client): Promise<Room[]> {
  const { data, error } = await client.from('rooms').select('id, name').order('created_at').order('id');
  if (error) fail(error);
  return data.map(toRoom);
}

/** Adds a Room to the signed-in Member's Household. Names are trimmed, 1 to 60 characters. */
export async function createRoom(client: Client, name: string): Promise<Room> {
  const { data, error } = await client.from('rooms').insert({ name: name.trim() }).select('id, name').single();
  if (error) fail(error);
  return toRoom(data);
}

/** Renames one of the Household's Rooms. */
export async function renameRoom(client: Client, roomId: string, name: string): Promise<Room> {
  const { data, error } = await client
    .from('rooms')
    .update({ name: name.trim() })
    .eq('id', roomId)
    .select('id, name')
    .single();
  if (error) fail(error);
  return toRoom(data);
}

/**
 * Deletes one of the Household's empty Rooms. A Room that still has Plants is refused with
 * RoomError 'room_has_plants', carrying how many Plants to move or delete first.
 */
export async function deleteRoom(client: Client, roomId: string): Promise<void> {
  const { error } = await client.rpc('delete_room', { room_id: roomId });
  if (error) fail(error);
}
