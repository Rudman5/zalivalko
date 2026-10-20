import type { Client } from './households.ts';

// Typed queries and mutations for the signed-in Member's Plants. Row-level security limits
// every call to their own Household.

export type Watering = {
  /** When it happened, as an ISO instant. */
  wateredAt: string;
  /** Who watered. Null if that person's account has since been deleted. */
  memberId: string | null;
};

/** A Plant's botanical identity. The common name is English, when one is known. */
export type Species = {
  scientificName: string;
  commonName: string | null;
};

export type Plant = {
  id: string;
  roomId: string;
  name: string;
  description: string;
  summerIntervalDays: number;
  winterIntervalDays: number;
  species: Species | null;
  /** The most recent Watering. Every Plant gets one when it is added. */
  lastWatering: Watering | null;
};

/** What a Member fills in when adding or editing a Plant. */
export type PlantDetails = {
  roomId: string;
  name: string;
  description: string;
  summerIntervalDays: number;
  winterIntervalDays: number;
  /** Null for none. Left out, adding means none and editing keeps the current Species. */
  species?: Species | null;
};

/** Why a change to a Plant was refused. */
export type PlantErrorReason =
  | 'plant_name_invalid'
  | 'plant_description_invalid'
  | 'watering_interval_invalid'
  | 'species_invalid'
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
  if (message.includes('species_invalid')) throw new PlantError('species_invalid');
  if (message === 'last_watered_in_future') throw new PlantError('last_watered_in_future');
  if (code === FOREIGN_KEY_VIOLATION && message.includes('plants_room_fkey')) {
    throw new PlantError('room_not_found');
  }
  if (code === NO_ROWS) throw new PlantError('plant_not_found');
  throw new Error(message);
}

const plantColumns =
  'id, room_id, name, description, summer_interval_days, winter_interval_days, species_scientific_name, species_common_name, waterings(watered_at, member_id)';

type PlantRow = {
  id: string;
  room_id: string;
  name: string;
  description: string;
  summer_interval_days: number;
  winter_interval_days: number;
  species_scientific_name: string | null;
  species_common_name: string | null;
  waterings: { watered_at: string; member_id: string | null }[];
};

function toPlant(row: PlantRow): Plant {
  const last = row.waterings[0];
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    description: row.description,
    summerIntervalDays: row.summer_interval_days,
    winterIntervalDays: row.winter_interval_days,
    species: row.species_scientific_name
      ? { scientificName: row.species_scientific_name, commonName: row.species_common_name }
      : null,
    lastWatering: last ? { wateredAt: new Date(last.watered_at).toISOString(), memberId: last.member_id } : null,
  };
}

// Only the latest Watering of each Plant comes along.
function selectPlants(client: Client) {
  return client
    .from('plants')
    .select(plantColumns)
    .order('watered_at', { referencedTable: 'waterings', ascending: false })
    .limit(1, { referencedTable: 'waterings' });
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
    species_scientific_name: details.species?.scientificName,
    species_common_name: details.species?.commonName ?? undefined,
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
      ...(details.species === undefined ? {} : speciesColumns(details.species)),
    })
    .eq('id', plantId)
    .select('id')
    .single();
  if (error) fail(error);
  return getPlant(client, plantId);
}

// Blank names count as none, as in create_plant.
function speciesColumns(species: Species | null) {
  const scientificName = species?.scientificName.trim() || null;
  const commonName = species?.commonName?.trim() || null;
  return { species_scientific_name: scientificName, species_common_name: commonName };
}

/** Deletes a Plant and its Waterings. The app asks the Member to confirm first. */
export async function deletePlant(client: Client, plantId: string): Promise<void> {
  const { error } = await client.from('plants').delete().eq('id', plantId).select('id').single();
  if (error) fail(error);
}
