import type { Client } from './households.ts';
import { toWatering, type Watering } from './waterings.ts';

export type { Watering };

// Typed queries and mutations for the signed-in Member's Plants. Row-level security limits
// every call to their own Household.

export type Plant = {
  id: string;
  roomId: string;
  name: string;
  description: string;
  summerIntervalDays: number;
  winterIntervalDays: number;
  /** The most recent Watering. Every Plant gets one when it is added. */
  lastWatering: Watering | null;
  /** The Watering before the last, or null if there's only one (which can't be undone). */
  previousWatering: Watering | null;
};

/** What a Member fills in when adding or editing a Plant. */
export type PlantDetails = {
  roomId: string;
  name: string;
  description: string;
  summerIntervalDays: number;
  winterIntervalDays: number;
};

/** Why a change to a Plant was refused. */
export type PlantErrorReason =
  | 'plant_name_invalid'
  | 'plant_description_invalid'
  | 'watering_interval_invalid'
  | 'last_watered_in_future'
  | 'room_not_found'
  | 'plant_not_found';

export class PlantError extends Error {
  constructor(readonly reason: PlantErrorReason) {
    super(reason);
    this.name = 'PlantError';
  }
}

type PostgrestError = { code: string; message: string };

const FOREIGN_KEY_VIOLATION = '23503';
const NO_ROWS = 'PGRST116';

function fail(error: PostgrestError): never {
  const { code, message } = error;
  if (message.includes('plant_name_invalid')) throw new PlantError('plant_name_invalid');
  if (message.includes('plant_description_invalid')) throw new PlantError('plant_description_invalid');
  if (message.includes('watering_interval_invalid')) throw new PlantError('watering_interval_invalid');
  if (message === 'last_watered_in_future') throw new PlantError('last_watered_in_future');
  if (code === FOREIGN_KEY_VIOLATION && message.includes('plants_room_fkey')) {
    throw new PlantError('room_not_found');
  }
  if (code === NO_ROWS) throw new PlantError('plant_not_found');
  throw new Error(message);
}

const plantColumns =
  'id, room_id, name, description, summer_interval_days, winter_interval_days, waterings(id, watered_at, member_id)';

type PlantRow = {
  id: string;
  room_id: string;
  name: string;
  description: string;
  summer_interval_days: number;
  winter_interval_days: number;
  waterings: { id: string; watered_at: string; member_id: string | null }[];
};

function toPlant(row: PlantRow): Plant {
  const [last, previous] = row.waterings;
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    description: row.description,
    summerIntervalDays: row.summer_interval_days,
    winterIntervalDays: row.winter_interval_days,
    lastWatering: last ? toWatering(last) : null,
    previousWatering: previous ? toWatering(previous) : null,
  };
}

// Only the latest two Waterings of each Plant come along.
function selectPlants(client: Client) {
  return client
    .from('plants')
    .select(plantColumns)
    .order('watered_at', { referencedTable: 'waterings', ascending: false })
    .order('id', { referencedTable: 'waterings', ascending: false })
    .limit(2, { referencedTable: 'waterings' });
}

/** The Household's Plants, by Name. */
export async function listPlants(client: Client): Promise<Plant[]> {
  const { data, error } = await selectPlants(client).order('name').order('id');
  if (error) fail(error);
  return data.map(toPlant);
}

/** One of the Household's Plants. */
export async function getPlant(client: Client, plantId: string): Promise<Plant> {
  const { data, error } = await selectPlants(client).eq('id', plantId).single();
  if (error) fail(error);
  return toPlant(data);
}

/**
 * Adds a Plant to one of the Household's Rooms and records its first Watering at
 * `lastWateredAt` (an ISO instant, not in the future), credited to the signed-in Member.
 */
export async function createPlant(
  client: Client,
  details: PlantDetails & { lastWateredAt: string },
): Promise<Plant> {
  const { data, error } = await client.rpc('create_plant', {
    room_id: details.roomId,
    name: details.name,
    description: details.description,
    summer_interval_days: details.summerIntervalDays,
    winter_interval_days: details.winterIntervalDays,
    last_watered_at: details.lastWateredAt,
  });
  if (error) fail(error);
  return getPlant(client, data);
}

/** Changes a Plant's details; a different `roomId` moves it to that Room. Its Waterings stay. */
export async function updatePlant(client: Client, plantId: string, details: PlantDetails): Promise<Plant> {
  const { error } = await client
    .from('plants')
    .update({
      room_id: details.roomId,
      name: details.name.trim(),
      description: details.description.trim(),
      summer_interval_days: details.summerIntervalDays,
      winter_interval_days: details.winterIntervalDays,
    })
    .eq('id', plantId)
    .select('id')
    .single();
  if (error) fail(error);
  return getPlant(client, plantId);
}

/** Deletes a Plant and its Waterings. The app asks the Member to confirm first. */
export async function deletePlant(client: Client, plantId: string): Promise<void> {
  const { error } = await client.from('plants').delete().eq('id', plantId).select('id').single();
  if (error) fail(error);
}
