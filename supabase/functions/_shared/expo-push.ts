// Sending pushes through Expo's push service.
//
// Plain TypeScript with no imports, so the Edge Functions (Deno) and the integration tests
// (Node, against a fake Expo push server) run the same code.
// Expo push API: https://docs.expo.dev/push-notifications/sending-notifications/

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const PUSH_BATCH = 100; // Expo's limit per request

/** Where to push: Expo's address (or a fake's), and its access token if the project needs one. */
export type ExpoPush = { url: string; accessToken?: string };

/** Expo's answer for one message. */
export type PushTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message: string; details?: { error?: string } };

/**
 * Sends `messages` in batches. Returns a ticket per message, in order, or null for each message
 * in a batch Expo couldn't be reached for or refused as a whole.
 */
export async function sendPushes(push: ExpoPush, messages: readonly { to: string }[]): Promise<(PushTicket | null)[]> {
  const tickets: (PushTicket | null)[] = [];
  for (let i = 0; i < messages.length; i += PUSH_BATCH) {
    const batch = messages.slice(i, i + PUSH_BATCH);
    const answered = await sendBatch(push, batch);
    batch.forEach((_, j) => tickets.push(answered?.[j] ?? null));
  }
  return tickets;
}

/** Whether Expo says the message's device no longer exists (the app was uninstalled). */
export function deviceGone(ticket: PushTicket | null): boolean {
  return ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered';
}

async function sendBatch(push: ExpoPush, messages: readonly { to: string }[]): Promise<PushTicket[] | null> {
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
    console.error(`Expo push couldn't be reached: ${e instanceof Error ? e.message : 'unknown error'}`);
    return null;
  }
}
