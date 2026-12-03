// Pushing to a Member's devices, whatever they are: Android (and iOS) apps through Expo push,
// browsers through Web Push.
//
// Only relative imports, so the Edge Functions (Deno) and the integration tests (Node) run the
// same code.
import type { ExpoPlatform } from '../../../src/notifications/payloads.ts';
import { deviceGone, EXPO_PUSH_URL, type ExpoPush, sendPushes } from './expo-push.ts';
import { sendWebPush, type Vapid, type WebPush } from './web-push.ts';

/**
 * A device as the database's push jobs return it (`private.push_devices`). A web device's
 * token is its push subscription's endpoint; p256dh and auth are the subscription's keys.
 */
export type PushDevice =
  | { platform: ExpoPlatform; token: string }
  | { platform: 'web'; token: string; p256dh: string; auth: string };

/** Where to push: Expo, and Web Push if its VAPID keys are set (else browsers get nothing). */
export type Pushes = { expo: ExpoPush; web: WebPush | null };

/**
 * One push to one device: `expo` is the Expo message (`Message`) without `to`, `web` the JSON
 * payload a browser gets. Each platform takes only its own.
 */
export type Delivery<Message extends { to: string }, WebPayload> = {
  device: PushDevice;
  expo: Omit<Message, 'to'>;
  web: WebPayload;
};

/**
 * What became of one push. delivered: the push service took it. gone: the device no longer
 * exists; forget it. unreachable: the push service couldn't be reached (a network error or a
 * 5xx); try again later. refused: the push service won't take it (logged); trying again would
 * be refused the same way. left out: a browser, while Web Push has no VAPID keys.
 */
export type Outcome = 'delivered' | 'gone' | 'unreachable' | 'refused' | 'left out';

/** Sends each delivery to its device; returns its outcome, in order. Never throws. */
export async function deliver<Message extends { to: string }, WebPayload>(
  push: Pushes,
  deliveries: readonly Delivery<Message, WebPayload>[],
): Promise<Outcome[]> {
  const outcomes: Outcome[] = deliveries.map(() => 'left out');

  const expo = deliveries.flatMap((d, i) => (d.device.platform === 'web' ? [] : [i]));
  const answers = await sendPushes(
    push.expo,
    expo.map((i) => ({ ...deliveries[i].expo, to: deliveries[i].device.token })),
  );
  expo.forEach((i, j) => {
    const answer = answers[j];
    if (typeof answer === 'string') outcomes[i] = answer;
    else if (answer.status === 'ok') outcomes[i] = 'delivered';
    else if (deviceGone(answer)) outcomes[i] = 'gone';
    else {
      console.error(`Expo refused a push: ${answer.message}`);
      outcomes[i] = 'refused';
    }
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
 * Whether something pushed to several devices should be tried again on the next run: no device
 * got it, and a push service couldn't be reached for at least one. Refusals and devices left
 * out don't count, so a push no service will ever take isn't sent again and again.
 */
export function worthRetrying(outcomes: readonly Outcome[]): boolean {
  return !outcomes.includes('delivered') && outcomes.includes('unreachable');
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

/**
 * Where the push jobs push, from the function's secrets: EXPO_PUSH_URL overrides Expo's push
 * address (for a fake), EXPO_ACCESS_TOKEN is needed only if the Expo project has enhanced push
 * security turned on, and Web Push needs the VAPID keys (see vapidFromEnv); without them
 * browsers are left out.
 */
export function pushesFromEnv(env: (name: string) => string | undefined): Pushes {
  const vapid = vapidFromEnv(env);
  return {
    expo: { url: env('EXPO_PUSH_URL') || EXPO_PUSH_URL, accessToken: env('EXPO_ACCESS_TOKEN') || undefined },
    web: vapid ? { vapid } : null,
  };
}
