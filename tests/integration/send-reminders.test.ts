import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant } from '../../src/data/plants.ts';
import { listMyDevices, registerDevice, setMyReminderSettings } from '../../src/data/reminders.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { waterPlant } from '../../src/data/waterings.ts';
import { localSupabase, resetData, signInAsNewPerson } from './helpers.ts';

// The send-reminders Edge Function pushes to EXPO_PUSH_URL, which supabase/functions/.env
// points at this fake Expo push server. pg_cron may also call the function while a test runs;
// each Reminder is still sent once, so the tests look at what the fake received, not at who
// sent it.
const FAKE_PUSH_PORT = 48100;
const CRON_SECRET = 'local-cron-secret'; // as in supabase/functions/.env

type PushMessage = { to: string; title: string; body: string; data: { type: string; plantId: string } };

let received: PushMessage[] = [];
/** Tokens the fake answers with DeviceNotRegistered, as Expo does for an uninstalled app. */
let unregisteredTokens = new Set<string>();
let server: http.Server;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const messages = JSON.parse(body) as PushMessage[];
      received.push(...messages);
      res.setHeader('content-type', 'application/json');
      res.end(
        JSON.stringify({
          data: messages.map((m) =>
            unregisteredTokens.has(m.to)
              ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
              : { status: 'ok', id: crypto.randomUUID() },
          ),
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(FAKE_PUSH_PORT, resolve));
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(async () => {
  await resetData();
  received = [];
  unregisteredTokens = new Set();
});

async function runSendReminders(secret = CRON_SECRET): Promise<Response> {
  return fetch(`${localSupabase.url}/functions/v1/send-reminders`, {
    method: 'POST',
    headers: { 'x-cron-secret': secret, 'content-type': 'application/json' },
    body: '{}',
  });
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/**
 * Ana and Bor share a flat. Their Reminder time is midnight UTC, so it has always come today.
 * The Fern is overdue (watered 10 days ago, every 3 days); the Cactus was just watered.
 */
async function flatWithAnOverdueFern() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  for (const member of [ana, bor]) {
    await setMyReminderSettings(member.client, { reminderTime: '00:00', timeZone: 'UTC' });
  }
  const living = await createRoom(ana.client, 'Living room');
  const plant = (name: string, intervalDays: number, lastWateredAt: string) =>
    createPlant(ana.client, {
      roomId: living.id,
      name,
      description: '',
      summerIntervalDays: intervalDays,
      winterIntervalDays: intervalDays,
      lastWateredAt,
    });
  const fern = await plant('Fern', 3, daysAgo(10));
  await plant('Cactus', 30, daysAgo(0));
  return { ana, bor, fern };
}

describe('the send-reminders job', () => {
  it('sends each Member a Reminder for each due Plant to every device they registered', async () => {
    const { ana, bor, fern } = await flatWithAnOverdueFern();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-tablet]', platform: 'android' });
    await registerDevice(bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });

    expect((await runSendReminders()).status).toBe(200);

    // Polled in case a pg_cron run claimed some of them and is still sending.
    await expect.poll(() => received.map((m) => m.to).sort()).toEqual([
      'ExponentPushToken[ana-phone]',
      'ExponentPushToken[ana-tablet]',
      'ExponentPushToken[bor-phone]',
    ]);
    for (const message of received) {
      expect(message).toMatchObject({
        title: 'Water Fern',
        body: 'Living room · 7 days overdue',
        data: { type: 'reminder', plantId: fern.id },
        categoryId: 'reminder',
        channelId: 'reminders',
      });
    }
  });

  it('does not send the same Reminder again the same day', async () => {
    const { ana } = await flatWithAnOverdueFern();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });

    await runSendReminders();
    await runSendReminders();

    expect(received).toHaveLength(1);
  });

  it('sends nothing for a Plant watered since it became due', async () => {
    const { ana, fern } = await flatWithAnOverdueFern();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await waterPlant(ana.client, fern.id);

    await runSendReminders();

    expect(received).toEqual([]);
  });

  it('forgets a device that Expo says is no longer registered', async () => {
    const { ana } = await flatWithAnOverdueFern();
    await registerDevice(ana.client, { token: 'ExponentPushToken[uninstalled]', platform: 'android' });
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    unregisteredTokens.add('ExponentPushToken[uninstalled]');

    await runSendReminders();

    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana-phone]', platform: 'android' }]);
  });

  it('refuses to run without the cron secret', async () => {
    await flatWithAnOverdueFern();
    expect((await runSendReminders('wrong')).status).toBe(403);
    expect(received).toEqual([]);
  });
});
