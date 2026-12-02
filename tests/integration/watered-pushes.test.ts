import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant } from '../../src/data/plants.ts';
import { registerDevice, registerWebDevice } from '../../src/data/reminders.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { undoWatering, waterPlant } from '../../src/data/waterings.ts';
import {
  sendWateredPushes,
  type WateredPushMessage,
} from '../../supabase/functions/send-watered-pushes/send.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

// When a Member records a Watering, the other Members' devices get a silent push so they can
// dismiss that Plant's Reminder. The send-watered-pushes job runs here in Node with the secret
// key, as the Edge Function runs it, against a fake Expo push server.

const FAKE_PUSH_PORT = 48601;
let received: WateredPushMessage[] = [];
let reachable = true;
let server: Server;
const pushUrl = `http://127.0.0.1:${FAKE_PUSH_PORT}/--/api/v2/push/send`;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (!reachable) {
        res.writeHead(503).end();
        return;
      }
      const messages = JSON.parse(body) as WateredPushMessage[];
      received.push(...messages);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: messages.map(() => ({ status: 'ok', id: crypto.randomUUID() })) }));
    });
  });
  await new Promise<void>((resolve) => server.listen(FAKE_PUSH_PORT, '127.0.0.1', resolve));
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(async () => {
  await resetData();
  received = [];
  reachable = true;
});

function run() {
  return sendWateredPushes({ db: admin, push: { url: pushUrl } });
}

/** Ana, Bor and Cene share a flat with a Fern; each has registered their phone, Bor a tablet too. */
async function flatWithAFern() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const cene = await signInAsNewPerson();
  await joinHousehold(cene.client, flat.inviteCode);
  const living = await createRoom(ana.client, 'Living room');
  const fern = await createPlant(ana.client, {
    roomId: living.id,
    name: 'Fern',
    description: '',
    intervals: { summer: 3, winter: 6 },
    lastWateredAt: '2026-10-10T10:00:00Z',
  });
  await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
  await registerDevice(bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });
  await registerDevice(bor.client, { token: 'ExponentPushToken[bor-tablet]', platform: 'android' });
  await registerDevice(cene.client, { token: 'ExponentPushToken[cene-phone]', platform: 'android' });
  // The Fern's first Watering, from creating it, isn't what these tests are about.
  await run();
  received = [];
  return { ana, bor, cene, fern };
}

describe('a Watering', () => {
  it('sends a silent push about the Plant to every other Member’s devices, not the waterer’s', async () => {
    const { ana, fern } = await flatWithAFern();

    await waterPlant(ana.client, fern.id, { id: crypto.randomUUID(), wateredAt: new Date().toISOString() });
    expect(await run()).toEqual({ sent: 3 });

    expect(received.map((m) => m.to).sort()).toEqual([
      'ExponentPushToken[bor-phone]',
      'ExponentPushToken[bor-tablet]',
      'ExponentPushToken[cene-phone]',
    ]);
    for (const message of received) {
      expect(message).toEqual({
        to: message.to,
        data: { type: 'watered', plantId: fern.id },
        priority: 'high',
        contentAvailable: true,
      });
    }
  });

  it('is not sent through Expo to a Member’s browser', async () => {
    const { ana, cene, fern } = await flatWithAFern();
    await registerWebDevice(cene.client, {
      endpoint: 'https://web.push.apple.com/cene-iphone',
      keys: {
        p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
    });

    await waterPlant(ana.client, fern.id);
    await run();

    expect(received.map((m) => m.to)).not.toContain('https://web.push.apple.com/cene-iphone');
    expect(received.map((m) => m.to)).toContain('ExponentPushToken[cene-phone]');
  });

  it('is pushed however it was recorded, once, even when the same tap is sent again', async () => {
    const { bor, fern } = await flatWithAFern();
    const tap = { id: crypto.randomUUID(), wateredAt: new Date().toISOString() };

    await waterPlant(bor.client, fern.id); // straight from the Plant screen
    await waterPlant(bor.client, fern.id, tap); // from the offline queue
    await waterPlant(bor.client, fern.id, tap); // the queue retrying it
    await run();
    await run();

    expect(received.map((m) => m.to).sort()).toEqual([
      'ExponentPushToken[ana-phone]',
      'ExponentPushToken[ana-phone]',
      'ExponentPushToken[cene-phone]',
      'ExponentPushToken[cene-phone]',
    ]);
  });

  it('reaches no one outside the Household', async () => {
    const { fern, ana } = await flatWithAFern();
    const dana = await signInAsNewPerson();
    await createHousehold(dana.client, 'House');
    await registerDevice(dana.client, { token: 'ExponentPushToken[dana-phone]', platform: 'android' });

    await waterPlant(ana.client, fern.id);
    await run();

    expect(received.map((m) => m.to)).not.toContain('ExponentPushToken[dana-phone]');
  });

  it('is pushed on the next run when Expo push could not be reached', async () => {
    const { ana, fern } = await flatWithAFern();
    await waterPlant(ana.client, fern.id);

    reachable = false;
    expect(await run()).toEqual({ sent: 0 });
    reachable = true;
    expect(await run()).toEqual({ sent: 3 });

    expect(received.every((m) => m.data.plantId === fern.id)).toBe(true);
  });

  it('is not pushed once undone', async () => {
    const { ana, fern } = await flatWithAFern();
    const watering = await waterPlant(ana.client, fern.id);

    await undoWatering(ana.client, watering.id);

    expect(await run()).toEqual({ sent: 0 });
  });
});
