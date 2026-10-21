// Sends a silent push for each newly recorded Watering to the other Members' devices, so the
// app can dismiss that Plant's Reminder there.
//
// Only relative imports, so the Edge Function (Deno) and the integration tests (Node, against
// a fake Expo push server) run the same code.
//
// Waterings are queued in watered_pushes by the database, whichever way they were recorded.
// A Watering whose push reached none of the devices (Expo couldn't be reached) goes back on
// the queue for the next run. Delivery isn't guaranteed: Android may drop a data push, and the
// Reminder then stays up until the Member dismisses it.
// Expo push API: https://docs.expo.dev/push-notifications/sending-notifications/

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const PUSH_BATCH = 100; // Expo's limit per request

/** The database calls the job needs: supabase-js's `rpc`, with the service role key. */
// Loosely typed so that both a typed (Node) and an untyped (Deno) client fit.
export type WateredPushesDatabase = {
  rpc(
    fn: 'claim_watered_pushes' | 'release_watered_pushes' | 'forget_devices',
    // deno-lint-ignore no-explicit-any
    args?: any,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type SendWateredPushesOptions = {
  db: WateredPushesDatabase;
  push: { url: string; accessToken?: string };
};

/**
 * A data-only push: no title or body, so nothing is shown. On Android it runs the app's
 * notification task even when the app is closed; `priority: 'high'` gets it through Doze.
 */
export type WateredPushMessage = {
  to: string;
  data: { type: 'watered'; plantId: string };
  priority: 'high';
  /** iOS: wake the app in the background. */
  contentAvailable: true;
};

type PushTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

type Claimed = { watering_id: string; plant_id: string; queued_at: string; tokens: string[] };

/** Sends the queued Waterings' pushes; returns how many messages Expo accepted. */
export async function sendWateredPushes({ db, push }: SendWateredPushesOptions): Promise<{ sent: number }> {
  const claimed = (await call(db, 'claim_watered_pushes')) as Claimed[];
  const messages = claimed.flatMap((watering) =>
    watering.tokens.map((to) => ({ watering, message: toMessage(watering.plant_id, to) })),
  );

  let sent = 0;
  const reached = new Set<string>();
  const failed = new Set<string>();
  const gone: string[] = [];
  for (let i = 0; i < messages.length; i += PUSH_BATCH) {
    const batch = messages.slice(i, i + PUSH_BATCH);
    const tickets = await pushBatch(push, batch.map((m) => m.message));
    batch.forEach(({ watering, message }, j) => {
      const ticket = tickets?.[j];
      if (ticket?.status === 'ok') {
        sent++;
        reached.add(watering.watering_id);
      } else if (ticket?.details?.error === 'DeviceNotRegistered') gone.push(message.to);
      else if (ticket) console.error(`Expo refused a watered push: ${ticket.message}`);
      else failed.add(watering.watering_id);
    });
  }

  if (gone.length > 0) await call(db, 'forget_devices', { tokens: gone });
  const retry = claimed.filter((w) => failed.has(w.watering_id) && !reached.has(w.watering_id));
  if (retry.length > 0) {
    await call(db, 'release_watered_pushes', {
      pushes: retry.map((w) => ({ wateringId: w.watering_id, queuedAt: w.queued_at })),
    });
  }
  return { sent };
}

function toMessage(plantId: string, to: string): WateredPushMessage {
  return { to, data: { type: 'watered', plantId }, priority: 'high', contentAvailable: true };
}

async function call(db: WateredPushesDatabase, fn: Parameters<WateredPushesDatabase['rpc']>[0], args?: object) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  return data;
}

/** Sends one batch; a ticket per message, or null if Expo couldn't be reached or refused it all. */
async function pushBatch(
  push: SendWateredPushesOptions['push'],
  messages: WateredPushMessage[],
): Promise<PushTicket[] | null> {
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
