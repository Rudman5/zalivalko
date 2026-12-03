// Sends the Reminders due now: to Android devices through Expo push, to browsers through Web
// Push.
//
// Only relative imports, so the Edge Function (Deno) and the integration tests (Node, against
// a fake Expo push server and a fake Web Push service) run the same code.
//
// The Watering rules' Reminder plan decides what to send, leaving out Members who paused their
// Reminders and the Plants each Member Muted. Each Reminder is first claimed in
// reminders_sent (Member, Plant, Member's day), so overlapping runs never send it twice. A
// claim whose push reached none of the Member's devices, of either kind, because a push service
// couldn't be reached is released, so the next run retries; one push services refused stays
// claimed (logged, not sent again today), and browsers are left out while Web Push has no VAPID
// keys. A device its push service says is gone is forgotten.
// A Member who chose the digest gets one notification a day listing their due Plants, each
// claimed on its own the same way, with the Watered all button.
import {
  DIGEST_CATEGORY,
  REMINDER_CATEGORY,
  REMINDERS_CHANNEL_ID,
  type DigestData,
  type ReminderData,
} from '../../../src/notifications/payloads.ts';
import { strings } from '../../../src/strings.ts';
import { call, type RpcDatabase } from '../_shared/database.ts';
import { deliver, type Outcome, type PushDevice, type Pushes, worthRetrying } from '../_shared/push-devices.ts';
import {
  reminderPlan,
  type Reminder,
  type ReminderMember,
  type ReminderPlant,
  type Winter,
} from '../../../src/watering-rules/index.ts';

export { EXPO_PUSH_URL } from '../_shared/expo-push.ts';

/** The database calls the job needs, with the service role key. */
export type RemindersDatabase = RpcDatabase<
  | 'reminder_job_state'
  | 'reminder_job_mutes'
  | 'reminder_job_snoozes'
  | 'claim_reminders'
  | 'release_reminders'
  | 'forget_devices'
>;

export type SendOptions = {
  db: RemindersDatabase;
  push: Pushes;
  /** The current instant (ISO). */
  now: string;
};

/**
 * A Reminder as pushed to an Expo device. Its data (see payloads.ts) names the Plants, so a
 * Watering elsewhere can find and clear it, and the Member's day it was sent for.
 */
export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: ReminderData | DigestData;
  channelId: string;
  categoryId: string;
  priority: 'high';
  sound: 'default';
};

type Plant = ReminderPlant & { name: string; roomName: string };
/**
 * A Reminder as pushed to a browser, JSON in the Web Push message: what to show, and the same
 * data as on Expo devices.
 */
export type WebPushPayload = Pick<PushMessage, 'title' | 'body' | 'data'>;

type Member = ReminderMember & { devices: PushDevice[] | null };
type HouseholdState = {
  household_id: string;
  winter: Winter;
  members: Member[];
  plants: (Omit<Plant, 'lastWateredAt'> & { lastWateredAt: string | null })[];
};
type MemberMutes = { member_id: string; paused: boolean; muted_plant_ids: string[] };

/** Sends what is due; returns how many Reminders reached at least one device. */
export async function sendReminders({ db, push, now }: SendOptions): Promise<{ sent: number }> {
  const households = (await call(db, 'reminder_job_state', { now })) as HouseholdState[];
  // Each Member's pause and Mutes.
  const mutes = new Map(
    ((await call(db, 'reminder_job_mutes')) as MemberMutes[]).map((m) => [m.member_id, m]),
  );
  const snoozes = Map.groupBy(
    (await call(db, 'reminder_job_snoozes')) as { member_id: string; plant_id: string; through: string }[],
    (s) => s.member_id,
  );

  const planned: { reminder: Reminder<Plant>; devices: PushDevice[] }[] = [];
  for (const state of households) {
    const plants = state.plants.filter((p): p is Plant => p.lastWateredAt !== null);
    const devices = new Map(state.members.map((m) => [m.id, m.devices ?? []]));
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
  // Only what this run claimed: another run sends the rest. A digest another run already
  // claimed part of went out today, so none of it is sent and its claims are given back.
  const toSend = planned.filter(({ reminder }) => toKeys(reminder).every((k) => claimed.has(keyString(k))));
  const givenBack = planned
    .filter((p) => !toSend.includes(p))
    .flatMap((p) => toKeys(p.reminder))
    .filter((k) => claimed.has(keyString(k)));
  const deliveries = toSend.flatMap(({ reminder, devices }, index) => {
    const expo = toMessage(reminder);
    const web: WebPushPayload = { title: expo.title, body: expo.body, data: expo.data };
    return devices.map((device) => ({ index, device, expo, web }));
  });

  const outcomes = await deliver(push, deliveries);
  const gone = deliveries.filter((_, i) => outcomes[i] === 'gone').map((d) => d.device.token);
  const byReminder: Outcome[][] = toSend.map(() => []);
  deliveries.forEach(({ index }, i) => byReminder[index].push(outcomes[i]));

  if (gone.length > 0) await call(db, 'forget_devices', { tokens: gone });
  const retry = toSend.filter((_, index) => worthRetrying(byReminder[index])).flatMap((p) => toKeys(p.reminder));
  await call(db, 'release_reminders', { reminders: [...retry, ...givenBack] });
  return { sent: byReminder.filter((o) => o.includes('delivered')).length };
}

type Key = { memberId: string; plantId: string; day: string };

/** A per-Plant Reminder is one claim; a digest is one for each of its Plants. */
function toKeys(r: Reminder): Key[] {
  const plants = r.kind === 'digest' ? r.plants.map((p) => p.plant) : [r.plant];
  return plants.map((plant) => ({ memberId: r.memberId, plantId: plant.id, day: r.day }));
}

function keyString(k: Key): string {
  return `${k.memberId}/${k.plantId}/${k.day}`;
}

function toMessage(reminder: Reminder<Plant>): Omit<PushMessage, 'to'> {
  if (reminder.kind === 'digest') {
    return {
      title: strings.reminders.digestTitle(reminder.plants.length),
      body: strings.reminders.digestBody(reminder.plants.map((p) => p.plant.name)),
      data: {
        type: 'digest',
        plantIds: reminder.plants.map((p) => p.plant.id),
        plantNames: reminder.plants.map((p) => p.plant.name),
        day: reminder.day,
      },
      channelId: REMINDERS_CHANNEL_ID,
      categoryId: DIGEST_CATEGORY,
      priority: 'high',
      sound: 'default',
    };
  }
  return {
    title: strings.reminders.title(reminder.plant.name),
    body: strings.reminders.body(reminder.plant.roomName, reminder.status),
    data: { type: 'reminder', plantId: reminder.plant.id, day: reminder.day },
    channelId: REMINDERS_CHANNEL_ID,
    categoryId: REMINDER_CATEGORY,
    priority: 'high',
    sound: 'default',
  };
}
