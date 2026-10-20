import type { Client } from './households.ts';

// The signed-in Member's Mutes (Plants they get no Reminders for) and whether they have paused
// all their Reminders. Both affect only that Member.

export type MuteErrorReason = 'not_in_household' | 'plant_not_found';

export class MuteError extends Error {
  constructor(readonly reason: MuteErrorReason) {
    super(reason);
    this.name = 'MuteError';
  }
}

function fail(error: { message: string }): never {
  for (const reason of ['not_in_household', 'plant_not_found'] as const) {
    if (error.message === reason) throw new MuteError(reason);
  }
  throw new Error(error.message);
}

/** The Plants the signed-in Member has Muted. */
export async function listMyMutedPlantIds(client: Client): Promise<string[]> {
  const { data, error } = await client.from('mutes').select('plant_id').order('created_at');
  if (error) fail(error);
  return data.map((m) => m.plant_id);
}

/** Mutes or unmutes a Plant for the signed-in Member. Doing it twice is harmless. */
export async function setPlantMuted(client: Client, plantId: string, muted: boolean): Promise<void> {
  const { error } = await client.rpc('set_plant_muted', { plant_id: plantId, muted });
  if (error) fail(error);
}

/** Whether the signed-in Member has paused all their Reminders. */
export async function areMyRemindersPaused(client: Client): Promise<boolean> {
  const { data: auth } = await client.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return false;
  const { data, error } = await client.from('members').select('reminders_paused').eq('user_id', me).maybeSingle();
  if (error) fail(error);
  return data?.reminders_paused ?? false;
}

/** Pauses or resumes all the signed-in Member's Reminders, e.g. while on holiday. */
export async function setRemindersPaused(client: Client, paused: boolean): Promise<void> {
  const { error } = await client.rpc('set_reminders_paused', { paused });
  if (error) fail(error);
}
