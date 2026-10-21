// Sends the Reminders due now through Expo push.
//
// Only relative imports, so the Edge Function (Deno) and the integration tests (Node, against
// a fake Expo push server) run the same code.
//
// The Watering rules' Reminder plan decides what to send, leaving out Members who paused their
// Reminders and the Plants each Member Muted. Each Reminder is first claimed in
// reminders_sent (Member, Plant, Member's day), so overlapping runs never send it twice; a
// claim whose push reached none of the Member's devices is released, so the next run retries.
// A Member who chose the digest gets one notification listing their due Plants, each claimed
// on its own the same way, with the Watered all button.
// Expo push API: https://docs.expo.dev/push-notifications/sending-notifications/
import { strings } from '../../../src/strings.ts';
import {
  reminderPlan,
  type Reminder,
  type ReminderMember,
  type ReminderPlant,
  type Winter,
} from '../../../src/watering-rules/index.ts';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const PUSH_BATCH = 100; // Expo's limit per request
const CHANNEL_ID = 'reminders'; // created by the app
const CATEGORY_ID = 'reminder';
const DIGEST_CATEGORY_ID = 'digest';

/** The database calls the job needs: supabase-js's `rpc`, with the service role key. */
// Loosely typed so that both a typed (Node) and an untyped (Deno) client fit.
export type RemindersDatabase = {
  rpc(
    fn:
      | 'reminder_job_state'
      | 'reminder_job_mutes'
      | 'reminder_job_snoozes'
      | 'claim_reminders'
      | 'release_reminders'
      | 'forget_devices',
    // deno-lint-ignore no-explicit-any
    args?: any,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type SendOptions = {
  db: RemindersDatabase;
  push: { url: string; accessToken?: string };
  /** The current instant (ISO). */
  now: string;
};

/**
 * What a pushed Reminder carries for the app: the Plant of a per-Plant Reminder, or the Plants
 * listed in a digest (with their names), so a Watering elsewhere can find and clear it, or show
 * the digest again without that Plant; and the Member's day it was sent for, which Tomorrow
 * snoozes through.
 */
export type ReminderData =
  | { type: 'reminder'; plantId: string; day: string }
  | { type: 'digest'; plantIds: string[]; plantNames: string[]; day: string };

/** A Reminder as pushed to a device. */
export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: ReminderData;
  channelId: string;
  categoryId: string;
  priority: 'high';
  sound: 'default';
};

type PushTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

type Plant = ReminderPlant & { name: string; roomName: string };
type Member = ReminderMember & { devices: string[] };
type HouseholdState = {
  household_id: string;
  winter: Winter;
  members: Member[];
  plants: (Omit<Plant, 'lastWateredAt'> & { lastWateredAt: string | null })[];
};
type MemberMutes = { member_id: string; paused: boolean; muted_plant_ids: string[] };

/** Sends what is due; returns how many Reminders reached at least one device. */
export async function sendReminders({ db, push, now }: SendOptions): Promise<{ sent: number }> {
  const households = (await call(db, 'reminder_job_state')) as HouseholdState[];
  // Each Member's pause and Mutes.
  const mutes = new Map(
    ((await call(db, 'reminder_job_mutes')) as MemberMutes[]).map((m) => [m.member_id, m]),
  );
  const snoozes = Map.groupBy(
    (await call(db, 'reminder_job_snoozes')) as { member_id: string; plant_id: string; through: string }[],
    (s) => s.member_id,
  );

  const planned: { reminder: Reminder<Plant>; devices: string[] }[] = [];
  for (const state of households) {
    const plants = state.plants.filter((p): p is Plant => p.lastWateredAt !== null);
    const devices = new Map(state.members.map((m) => [m.id, m.devices]));
    const members = state.members.map((m) => ({
      ...m,
      paused: mutes.get(m.id)?.paused ?? false,
      mutedPlantIds: mutes.get(m.id)?.muted_plant_ids ?? [],
      snoozes: (snoozes.get(m.id) ?? []).map((s) => ({ plantId: s.plant_id, through: s.through })),
    }));
    for (const reminder of reminderPlan({ now, winter: state.winter, plants, members })) {
      planned.push({ reminder, devices: devices.get(reminder.memberId) ?? [] });
    }
  }
  if (planned.length === 0) return { sent: 0 };

  const claimed = new Set(
    ((await call(db, 'claim_reminders', { reminders: planned.flatMap((p) => toKeys(p.reminder)) })) as {
      member_id: string;
      plant_id: string;
      day: string;
    }[]).map((row) => keyString({ memberId: row.member_id, plantId: row.plant_id, day: row.day })),
  );
  // Only what this run claimed: another run sends the rest.
  const toSend = planned.flatMap(({ reminder, devices }) => {
    const mine = onlyClaimed(reminder, claimed);
    return mine ? [{ reminder: mine, devices }] : [];
  });
  const messages = toSend.flatMap(({ reminder, devices }, index) =>
    devices.map((to) => ({ index, message: toMessage(reminder, to) })),
  );

  const delivered = new Set<number>();
  const gone: string[] = [];
  for (let i = 0; i < messages.length; i += PUSH_BATCH) {
    const batch = messages.slice(i, i + PUSH_BATCH);
    const tickets = await pushBatch(push, batch.map((m) => m.message));
    batch.forEach(({ index, message }, j) => {
      const ticket = tickets?.[j];
      if (ticket?.status === 'ok') delivered.add(index);
      else if (ticket?.details?.error === 'DeviceNotRegistered') gone.push(message.to);
      else if (ticket) console.error(`Expo refused a Reminder: ${ticket.message}`);
    });
  }

  if (gone.length > 0) await call(db, 'forget_devices', { tokens: gone });
  const failed = toSend.filter((_, index) => !delivered.has(index)).flatMap((p) => toKeys(p.reminder));
  await call(db, 'release_reminders', { reminders: failed });
  return { sent: delivered.size };
}

type Key = { memberId: string; plantId: string; day: string };

/** A per-Plant Reminder is one claim; a digest is one for each of its Plants. */
function toKeys(r: Reminder): Key[] {
  const plants = r.kind === 'digest' ? r.plants.map((p) => p.plant) : [r.plant];
  return plants.map((plant) => ({ memberId: r.memberId, plantId: plant.id, day: r.day }));
}

/** The Reminder as far as this run claimed it, or null if it claimed none of it. */
function onlyClaimed(r: Reminder<Plant>, claimed: Set<string>): Reminder<Plant> | null {
  const isClaimed = (plant: Plant) => claimed.has(keyString({ memberId: r.memberId, plantId: plant.id, day: r.day }));
  if (r.kind === 'plant') return isClaimed(r.plant) ? r : null;
  const plants = r.plants.filter((p) => isClaimed(p.plant));
  return plants.length > 0 ? { ...r, plants } : null;
}

function keyString(k: Key): string {
  return `${k.memberId}/${k.plantId}/${k.day}`;
}

async function call(db: RemindersDatabase, fn: Parameters<RemindersDatabase['rpc']>[0], args?: object) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  return data;
}

function toMessage(reminder: Reminder<Plant>, to: string): PushMessage {
  if (reminder.kind === 'digest') {
    return {
      to,
      title: strings.reminders.digestTitle(reminder.plants.length),
      body: strings.reminders.digestBody(reminder.plants.map((p) => p.plant.name)),
      data: {
        type: 'digest',
        plantIds: reminder.plants.map((p) => p.plant.id),
        plantNames: reminder.plants.map((p) => p.plant.name),
        day: reminder.day,
      },
      channelId: CHANNEL_ID,
      categoryId: DIGEST_CATEGORY_ID,
      priority: 'high',
      sound: 'default',
    };
  }
  return {
    to,
    title: strings.reminders.title(reminder.plant.name),
    body: strings.reminders.body(reminder.plant.roomName, reminder.status),
    data: { type: 'reminder', plantId: reminder.plant.id, day: reminder.day },
    channelId: CHANNEL_ID,
    categoryId: CATEGORY_ID,
    priority: 'high',
    sound: 'default',
  };
}

/** Sends one batch; a ticket per message, or null if Expo couldn't be reached or refused it all. */
async function pushBatch(push: SendOptions['push'], messages: PushMessage[]): Promise<PushTicket[] | null> {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
  if (push.accessToken) headers.authorization = `Bearer ${push.accessToken}`;
  try {
    const response = await fetch(push.url, { method: 'POST', headers, body: JSON.stringify(messages) });
    if (!response.ok) {
      console.error(`Expo push answered ${response.status}`);
      return null;
    }
    const body = await response.json();
    return Array.isArray(body?.data) ? body.data : null;
  } catch (e) {
    console.error(`Expo push couldn't be reached: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}
