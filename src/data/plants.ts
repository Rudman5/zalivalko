import type { WateringIntervals } from '../watering-rules/index.ts';
import type { Client } from './households.ts';
import { toWatering, type Watering } from './waterings.ts';

export type { Watering };

// Typed queries and mutations for the signed-in Member's Plants. Row-level security limits
// every call to their own Household.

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
  /**
   * The page its description comes from (a Care suggestion's, from Wikipedia), to credit
   * wherever the description is shown; null for a description the Household wrote.
   */
  descriptionSourceUrl: string | null;
  intervals: WateringIntervals;
  species: Species | null;
  /** The most recent Watering. Every Plant gets one when it is added. */
  lastWatering: Watering | null;
  /** The Watering before the last, or null if there's only one (which can't be undone). */
  previousWatering: Watering | null;
  /** Where its photo is stored, if it has one. Show it with `photoUrls`. */
  photoPath: string | null;
};

/** A picture to store as a Plant's photo. */
export type Photo = {
  /** Read from the device's files on Android, or the browser's Blob on the website. */
  bytes: ArrayBuffer | Blob;
  /** image/jpeg, image/png or image/webp. */
  contentType: string;
};

/** What a Member fills in when adding or editing a Plant. */
export type PlantDetails = {
  roomId: string;
  name: string;
  description: string;
  intervals: WateringIntervals;
  /** Null for none. Left out, adding means none and editing keeps the current Species. */
  species?: Species | null;
  /**
   * The page a Care suggestion's description came from, when that is the description. Left
   * out, adding means none and editing keeps it unless the description changes.
   */
  descriptionSourceUrl?: string | null;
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
  'id, room_id, name, description, description_source_url, summer_interval_days, winter_interval_days, species_scientific_name, species_common_name, photo_path, waterings(id, watered_at, member_id)';

type PlantRow = {
  id: string;
  room_id: string;
  name: string;
  description: string;
  description_source_url: string | null;
  summer_interval_days: number;
  winter_interval_days: number;
  species_scientific_name: string | null;
  species_common_name: string | null;
  photo_path: string | null;
  waterings: { id: string; watered_at: string; member_id: string | null }[];
};

function toPlant(row: PlantRow): Plant {
  const [last, previous] = row.waterings;
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    description: row.description,
    descriptionSourceUrl: row.description_source_url,
    intervals: { summer: row.summer_interval_days, winter: row.winter_interval_days },
    species: row.species_scientific_name
      ? { scientificName: row.species_scientific_name, commonName: row.species_common_name }
      : null,
    lastWatering: last ? toWatering(last) : null,
    previousWatering: previous ? toWatering(previous) : null,
    photoPath: row.photo_path,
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
 * `lastWateredAt` (an ISO instant), credited to the signed-in Member. A time ahead of the
 * server's clock (a phone clock that's fast) is recorded as now; over a day ahead is refused.
 */
export async function createPlant(
  client: Client,
  details: PlantDetails & { lastWateredAt: string },
): Promise<Plant> {
  const { data, error } = await client.rpc('create_plant', {
    room_id: details.roomId,
    name: details.name,
    description: details.description,
    summer_interval_days: details.intervals.summer,
    winter_interval_days: details.intervals.winter,
    last_watered_at: details.lastWateredAt,
    species_scientific_name: details.species?.scientificName,
    species_common_name: details.species?.commonName ?? undefined,
    description_source_url: details.descriptionSourceUrl ?? undefined,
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
      summer_interval_days: details.intervals.summer,
      winter_interval_days: details.intervals.winter,
      ...(details.species === undefined ? {} : speciesColumns(details.species)),
      ...(details.descriptionSourceUrl === undefined ? {} : { description_source_url: details.descriptionSourceUrl }),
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

/**
 * Deletes a Plant with its Waterings and photo. The app asks the Member to confirm first.
 */
export async function deletePlant(client: Client, plantId: string): Promise<void> {
  const { data, error } = await client
    .from('plants')
    .delete()
    .eq('id', plantId)
    .select('photo_path')
    .single();
  if (error) fail(error);
  if (data.photo_path) await removePhoto(client, data.photo_path);
}

const PHOTOS_BUCKET = 'plant-photos';

const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Stores `photo` as the Plant's photo, replacing and removing any photo it had. Each photo
 * gets a new path, so a cached picture of the old photo is never shown for the new one.
 */
export async function setPlantPhoto(client: Client, plantId: string, photo: Photo): Promise<Plant> {
  const { data: plant, error } = await client
    .from('plants')
    .select('household_id, photo_path')
    .eq('id', plantId)
    .single();
  if (error) fail(error);

  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const path = `${plant.household_id}/${plantId}/${unique}.${extensions[photo.contentType] ?? 'jpg'}`;
  const photos = client.storage.from(PHOTOS_BUCKET);
  const upload = await photos.upload(path, photo.bytes, { contentType: photo.contentType });
  if (upload.error) throw new Error(upload.error.message);

  const { error: updateError } = await client
    .from('plants')
    .update({ photo_path: path })
    .eq('id', plantId)
    .select('id')
    .single();
  if (updateError) {
    await removePhoto(client, path);
    fail(updateError);
  }
  if (plant.photo_path) await removePhoto(client, plant.photo_path);
  return getPlant(client, plantId);
}

// The Plant no longer points at the photo, so if removing it fails it is an orphan only the
// Household can read, not a leak. Not worth failing the Member's action over.
async function removePhoto(client: Client, path: string): Promise<void> {
  const { error } = await client.storage.from(PHOTOS_BUCKET).remove([path]);
  if (error) console.warn(`Couldn't remove photo ${path}`, error);
}

/**
 * Short-lived URLs to show photos, by photo path, in one request. A path the Member may not
 * read, or that is gone, maps to null.
 */
export async function photoUrls(
  client: Client,
  paths: string[],
): Promise<Record<string, string | null>> {
  if (paths.length === 0) return {};
  const { data, error } = await client.storage.from(PHOTOS_BUCKET).createSignedUrls(paths, 60 * 60);
  if (error) throw new Error(error.message);
  const urls: Record<string, string | null> = Object.fromEntries(paths.map((p) => [p, null]));
  for (const signed of data) {
    if (signed.path && !signed.error && signed.signedUrl) urls[signed.path] = signed.signedUrl;
  }
  return urls;
}
