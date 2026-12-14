import type { Client } from './households.ts';

// Recording Waterings, the Watering history, and undoing the latest Watering. Row-level
// security limits every call to the signed-in Member's Household.

export type Watering = {
  id: string;
  /** When it happened, as an ISO instant. */
  wateredAt: string;
  /** Who watered. Null if that person has since been deleted. */
  memberId: string | null;
};

/** Why recording or undoing a Watering was refused. */
export type WateringErrorReason =
  | 'plant_not_found'
  | 'watering_not_found'
  | 'not_latest_watering'
  | 'only_watering';

export class WateringError extends Error {
  constructor(readonly reason: WateringErrorReason) {
    super(reason);
    this.name = 'WateringError';
  }
}

const FOREIGN_KEY_VIOLATION = '23503';

function fail(error: { code: string; message: string }): never {
  if (error.code === FOREIGN_KEY_VIOLATION && error.message.includes('waterings_plant_fkey')) {
    throw new WateringError('plant_not_found');
  }
  for (const reason of ['plant_not_found', 'watering_not_found', 'not_latest_watering', 'only_watering'] as const) {
    if (error.message === reason) throw new WateringError(reason);
  }
  throw new Error(error.message);
}

type WateringRow = { id: string; watered_at: string; member_id: string | null };

const wateringColumns = 'id, watered_at, member_id';

export function toWatering(row: WateringRow): Watering {
  return { id: row.id, wateredAt: new Date(row.watered_at).toISOString(), memberId: row.member_id };
}

/** A Watering as tapped on the device, before the server has it. */
export type Tap = {
  /** Generated on the device, so sending the same tap again records it once. */
  id: string;
  /** When the Member tapped Watered, as an ISO instant. */
  wateredAt: string;
};

/**
 * Records that the signed-in Member watered a Plant. Allowed any time, even before it's due.
 * Without a `tap` it's recorded as now; with one, at the tap's time and id, once however often
 * it's sent (the offline Watering queue sends taps this way).
 */
export async function waterPlant(client: Client, plantId: string, tap?: Tap): Promise<Watering> {
  if (tap) {
    const { data, error } = await client
      .rpc('record_watering', { watering_id: tap.id, plant_id: plantId, watered_at: tap.wateredAt })
      .single();
    if (error) fail(error);
    return toWatering(data);
  }
  const { data, error } = await client
    .from('waterings')
    .insert({ plant_id: plantId })
    .select(wateringColumns)
    .single();
  if (error) fail(error);
  return toWatering(data);
}

/** A Plant's most recent Waterings, newest first. */
export async function listWaterings(client: Client, plantId: string, limit = 10): Promise<Watering[]> {
  const { data, error } = await client
    .from('waterings')
    .select(wateringColumns)
    .eq('plant_id', plantId)
    .order('watered_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return data.map(toWatering);
}

/**
 * Removes a Plant's latest Watering, moving its Due date back. Pass the Watering being undone:
 * an older one, or the Plant's only one, is refused.
 */
export async function undoWatering(client: Client, wateringId: string): Promise<void> {
  const { error } = await client.rpc('undo_watering', { watering_id: wateringId });
  if (error) fail(error);
}
