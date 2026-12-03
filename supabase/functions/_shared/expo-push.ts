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
 * What became of one message: Expo's ticket for it, or, for a batch Expo didn't answer with
 * tickets, `unreachable` (a network error or a 5xx: worth trying again) or `refused` (any other
 * answer: trying again would be refused the same way).
 */
export type PushAnswer = PushTicket | 'unreachable' | 'refused';

/** Sends `messages` in batches. Returns an answer per message, in order. */
export async function sendPushes(push: ExpoPush, messages: readonly { to: string }[]): Promise<PushAnswer[]> {
  const answers: PushAnswer[] = [];
  for (let i = 0; i < messages.length; i += PUSH_BATCH) {
    const batch = messages.slice(i, i + PUSH_BATCH);
    const answered = await sendBatch(push, batch);
    batch.forEach((_, j) => answers.push(typeof answered === 'string' ? answered : (answered[j] ?? 'refused')));
  }
  return answers;
}

/** Whether Expo says the message's device no longer exists (the app was uninstalled). */
export function deviceGone(answer: PushAnswer): boolean {
  return typeof answer === 'object' && answer.status === 'error' && answer.details?.error === 'DeviceNotRegistered';
}

// Raw fetch, not fetchJson: see CODING_STANDARDS.md, "Push senders". Expo's address carries no
// secret, so its errors may be logged as they are.
async function sendBatch(
  push: ExpoPush,
  messages: readonly { to: string }[],
): Promise<PushTicket[] | 'unreachable' | 'refused'> {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
  if (push.accessToken) headers.authorization = `Bearer ${push.accessToken}`;
  let response: Response;
  try {
    response = await fetch(push.url, { method: 'POST', headers, body: JSON.stringify(messages) });
  } catch (e) {
    console.error(`Expo push couldn't be reached: ${e instanceof Error ? e.message : 'unknown error'}`);
    return 'unreachable';
  }
  if (!response.ok) {
    await response.body?.cancel();
    console.error(`Expo push answered ${response.status}`);
    return response.status >= 500 ? 'unreachable' : 'refused';
  }
  try {
    const body = await response.json();
    if (Array.isArray(body?.data)) return body.data;
  } catch {
    // Not JSON: handled below.
  }
  console.error('Expo push answered without tickets');
  return 'refused';
}
