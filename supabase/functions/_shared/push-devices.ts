// Pushing to a Member's devices, whatever they are: Android (and iOS) apps through Expo push,
// browsers through Web Push.
//
// Only relative imports, so the Edge Functions (Deno) and the integration tests (Node) run the
// same code.
import { deviceGone, type ExpoPush, sendPushes } from './expo-push.ts';
import { sendWebPush, type Vapid, type WebPush } from './web-push.ts';

/**
 * A device as the database's push jobs return it (`private.push_devices`). A web device's
 * token is its push subscription's endpoint; p256dh and auth are the subscription's keys.
 */
export type PushDevice =
  | { platform: 'android' | 'ios'; token: string }
  | { platform: 'web'; token: string; p256dh: string; auth: string };

/** Where to push: Expo, and Web Push if its VAPID keys are set (else browsers get nothing). */
export type Pushes = { expo: ExpoPush; web: WebPush | null };

/**
 * One push to one device: `expo` is the Expo message without `to`, `web` the JSON payload a
 * browser gets. Each platform takes only its own.
 */
export type Delivery = { device: PushDevice; expo: object; web: unknown };

/** delivered: the push service took it. gone: the device no longer exists; forget it. */
export type Outcome = 'delivered' | 'gone' | 'failed';

/** Sends each delivery to its device; returns its outcome, in order. Never throws. */
export async function deliver(push: Pushes, deliveries: readonly Delivery[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = deliveries.map(() => 'failed');

  const expo = deliveries.flatMap((d, i) => (d.device.platform === 'web' ? [] : [i]));
  const tickets = await sendPushes(
    push.expo,
    expo.map((i) => ({ ...deliveries[i].expo, to: deliveries[i].device.token })),
  );
  expo.forEach((i, j) => {
    const ticket = tickets[j];
    if (ticket?.status === 'ok') outcomes[i] = 'delivered';
    else if (deviceGone(ticket)) outcomes[i] = 'gone';
    else if (ticket) console.error(`Expo refused a push: ${ticket.message}`);
  });

  const web = deliveries.flatMap((d, i) => (d.device.platform === 'web' ? [i] : []));
  const webPush = push.web;
  if (web.length > 0 && !webPush) console.error('Web Push is not set up (no VAPID keys): browsers get nothing');
  else if (webPush) {
    await Promise.all(
      web.map(async (i) => {
        const device = deliveries[i].device as Extract<PushDevice, { platform: 'web' }>;
        outcomes[i] = await sendWebPush(
          webPush,
          { endpoint: device.token, p256dh: device.p256dh, auth: device.auth },
          JSON.stringify(deliveries[i].web),
        );
      }),
    );
  }
  return outcomes;
}

/**
 * The VAPID key pair from the function's secrets, or null if they aren't set. `subject` is the
 * contact push services see; it defaults to the website.
 */
export function vapidFromEnv(env: (name: string) => string | undefined): Vapid | null {
  const publicKey = env('VAPID_PUBLIC_KEY');
  const privateKey = env('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: env('VAPID_SUBJECT') || 'https://zalivalko.netlify.app' };
}
