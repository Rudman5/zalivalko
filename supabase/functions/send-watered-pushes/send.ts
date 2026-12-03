// Sends a push for each newly recorded Watering to the other Members' devices, so they can
// clear that Plant's Reminder there.
//
// Only relative imports, so the Edge Function (Deno) and the integration tests (Node, against
// a fake Expo push server and a fake Web Push service) run the same code.
//
// Waterings are queued in watered_pushes by the database, whichever way they were recorded.
// Android devices get a silent push, which dismisses the Reminder. A browser must show
// something for every push, so it gets one only if its Member had a Reminder for the Plant
// today (the database decides), naming the Plant and who watered it, which replaces that
// Reminder. A Watering whose push reached none of its devices because a push service couldn't
// be reached goes back on the queue for the next run; one a push service refused is logged and
// dropped, and browsers are left out while Web Push has no VAPID keys. A device its push
// service says is gone is forgotten.
// Delivery isn't guaranteed: Android may drop a data push, and the Reminder then stays up until
// the Member dismisses it.

import type { WateredData, WebWateredData } from '../../../src/notifications/payloads.ts';
import { strings } from '../../../src/strings.ts';
import { call, type RpcDatabase } from '../_shared/database.ts';
import { deliver, type Outcome, type PushDevice, type Pushes, worthRetrying } from '../_shared/push-devices.ts';

export { EXPO_PUSH_URL } from '../_shared/expo-push.ts';

/** The database calls the job needs, with the service role key. */
export type WateredPushesDatabase = RpcDatabase<'claim_watered_pushes' | 'release_watered_pushes' | 'forget_devices'>;

export type SendWateredPushesOptions = {
  db: WateredPushesDatabase;
  push: Pushes;
};

/**
 * A data-only push to an Expo device: no title or body, so nothing is shown. On Android it
 * runs the app's notification task even when the app is closed; `priority: 'high'` gets it
 * through Doze.
 */
export type WateredPushMessage = {
  to: string;
  data: WateredData;
  priority: 'high';
  /** iOS: wake the app in the background. */
  contentAvailable: true;
};

/** A watered push as a browser gets it, JSON in the Web Push message: what to show, and the data. */
export type WateredWebPayload = { title: string; body: string; data: WebWateredData };

type Claimed = {
  watering_id: string;
  plant_id: string;
  queued_at: string;
  plant_name: string;
  /** Null if the waterer has left the Household since. */
  watered_by: string | null;
  devices: PushDevice[];
};

/** Sends the queued Waterings' pushes; returns how many messages a push service took. */
export async function sendWateredPushes({ db, push }: SendWateredPushesOptions): Promise<{ sent: number }> {
  const claimed = (await call(db, 'claim_watered_pushes')) as Claimed[];
  const deliveries = claimed.flatMap((watering) => {
    const expo = toMessage(watering.plant_id);
    const web = toWebPayload(watering);
    return watering.devices.map((device) => ({ watering, device, expo, web }));
  });

  const outcomes = await deliver(push, deliveries);
  const sent = outcomes.filter((o) => o === 'delivered').length;
  const gone = deliveries.filter((_, i) => outcomes[i] === 'gone').map((d) => d.device.token);
  const byWatering = new Map<string, Outcome[]>();
  deliveries.forEach(({ watering }, i) => {
    byWatering.set(watering.watering_id, [...(byWatering.get(watering.watering_id) ?? []), outcomes[i]]);
  });

  if (gone.length > 0) await call(db, 'forget_devices', { tokens: gone });
  const retry = claimed.filter((w) => worthRetrying(byWatering.get(w.watering_id) ?? []));
  if (retry.length > 0) {
    await call(db, 'release_watered_pushes', {
      pushes: retry.map((w) => ({ wateringId: w.watering_id, queuedAt: w.queued_at })),
    });
  }
  return { sent };
}

function toMessage(plantId: string): Omit<WateredPushMessage, 'to'> {
  return { data: { type: 'watered', plantId }, priority: 'high', contentAvailable: true };
}

function toWebPayload(watering: Claimed): WateredWebPayload {
  const wateredBy = watering.watered_by ?? strings.watering.formerMember;
  return {
    title: strings.reminders.wateredByTitle(watering.plant_name),
    body: strings.reminders.wateredByBody(wateredBy),
    data: { type: 'watered', plantId: watering.plant_id, plantName: watering.plant_name, wateredBy },
  };
}
