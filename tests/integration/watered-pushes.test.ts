import { createServer, type Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold, setMyDisplayName } from '../../src/data/households.ts';
import { createPlant } from '../../src/data/plants.ts';
import { listMyDevices, registerDevice, registerWebDevice, setMyReminderSettings } from '../../src/data/reminders.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { undoWatering, waterPlant } from '../../src/data/waterings.ts';
import {
  sendWateredPushes,
  type WateredPushMessage,
} from '../../supabase/functions/send-watered-pushes/send.ts';
import { generateVapidKeys } from '../../supabase/functions/_shared/web-push.ts';
import { startFakeWebPush } from './fake-web-push.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

// When a Member records a Watering, the other Members' devices get a silent push so they can
// dismiss that Plant's Reminder. The send-watered-pushes job runs here in Node with the secret
// key, as the Edge Function runs it, against a fake Expo push server and a fake Web Push service.

const FAKE_PUSH_PORT = 48601;
let received: WateredPushMessage[] = [];
/** 200 with a ticket per message, 503 (Expo down), or 400 (Expo refuses the whole request). */
let expoAnswers: 200 | 503 | 400 = 200;
/** Tokens Expo refuses a push for, with an error other than DeviceNotRegistered. */
let refusedTokens = new Set<string>();
let server: Server;
const pushUrl = `http://127.0.0.1:${FAKE_PUSH_PORT}/--/api/v2/push/send`;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (expoAnswers !== 200) {
        res.writeHead(expoAnswers).end();
        return;
      }
      const messages = JSON.parse(body) as WateredPushMessage[];
      received.push(...messages);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          data: messages.map((m) =>
            refusedTokens.has(m.to)
              ? { status: 'error', message: 'too many', details: { error: 'MessageRateExceeded' } }
              : { status: 'ok', id: crypto.randomUUID() },
          ),
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(FAKE_PUSH_PORT, '127.0.0.1', resolve));
  vapid = { ...(await generateVapidKeys()), subject: 'mailto:plants@example.com' };
  webPush = await startFakeWebPush(vapid.publicKey);
});

let vapid: { publicKey: string; privateKey: string; subject: string };
let webPush: Awaited<ReturnType<typeof startFakeWebPush>>;

afterAll(async () => {
  await webPush.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await resetData();
  received = [];
  expoAnswers = 200;
  refusedTokens = new Set();
  webPush.reset();
});

afterEach(() => {
  // Every Web Push carried a VAPID authorisation the push service accepted.
  expect(webPush.state.refused).toEqual([]);
});

function run({ withVapid = true } = {}) {
  return sendWateredPushes({
    db: admin,
    push: { expo: { url: pushUrl }, web: withVapid ? { vapid, fetch: webPush.fetch } : null },
  });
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

    expoAnswers = 503;
    expect(await run()).toEqual({ sent: 0 });
    expoAnswers = 200;
    expect(await run()).toEqual({ sent: 3 });

    expect(received.every((m) => m.data.plantId === fern.id)).toBe(true);
  });

  it('is dropped, not retried, when Expo push refuses the request', async () => {
    const { ana, fern } = await flatWithAFern();
    await waterPlant(ana.client, fern.id);

    expoAnswers = 400;
    expect(await run()).toEqual({ sent: 0 });
    expoAnswers = 200;
    expect(await run()).toEqual({ sent: 0 });

    expect(received).toEqual([]);
  });

  it('is dropped, not retried, when Expo push refuses every device’s push', async () => {
    const { ana, fern } = await flatWithAFern();
    refusedTokens = new Set(['ExponentPushToken[bor-phone]', 'ExponentPushToken[bor-tablet]', 'ExponentPushToken[cene-phone]']);
    await waterPlant(ana.client, fern.id);

    expect(await run()).toEqual({ sent: 0 });
    refusedTokens = new Set();
    received = [];
    expect(await run()).toEqual({ sent: 0 });

    expect(received).toEqual([]);
  });

  it('is not pushed once undone', async () => {
    const { ana, fern } = await flatWithAFern();
    const watering = await waterPlant(ana.client, fern.id);

    await undoWatering(ana.client, watering.id);

    expect(await run()).toEqual({ sent: 0 });
  });
});

describe('a Watering, for a Member’s browser', () => {
  /** Cene's iPhone web app, subscribed with the fake push service and registered. */
  async function cenesIphone(cene: { client: Parameters<typeof registerWebDevice>[0] }) {
    const browser = await webPush.subscribe('cene-iphone');
    const { endpoint, p256dh, auth } = browser.subscription;
    await registerWebDevice(cene.client, { endpoint, keys: { p256dh, auth } });
    return endpoint;
  }

  /** The Member's day now, in their time zone (`YYYY-MM-DD`). */
  function dayIn(timeZone: string, offsetDays = 0): string {
    const at = new Date(Date.now() + offsetDays * 24 * 3600 * 1000);
    return at.toLocaleDateString('en-CA', { timeZone });
  }

  /** Records that the Member was sent a Reminder for the Plant on `day`, as send-reminders does. */
  async function remindedOn(memberId: string, plantId: string, day: string) {
    const { error } = await admin.from('reminders_sent').insert({ member_id: memberId, plant_id: plantId, day });
    if (error) throw error;
  }

  it('is pushed with the Plant’s Name and the waterer’s name when the Member had a Reminder for it today', async () => {
    const { ana, cene, fern } = await flatWithAFern();
    await setMyDisplayName(ana.client, 'Ana');
    // A time zone whose day isn't UTC's right now, so "today" must be the Member's day.
    const timeZone = dayIn('Pacific/Kiritimati') !== dayIn('UTC') ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago';
    await setMyReminderSettings(cene.client, { timeZone });
    const iphone = await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn(timeZone));

    await waterPlant(ana.client, fern.id);
    expect(await run()).toEqual({ sent: 4 });

    expect(webPush.state.received).toEqual([
      {
        endpoint: iphone,
        payload: {
          title: 'Fern',
          body: 'Watered by Ana',
          data: { type: 'watered', plantId: fern.id, plantName: 'Fern', wateredBy: 'Ana' },
        },
      },
    ]);
    // Android phones get the same silent push as before.
    expect(received.map((m) => m.to)).toContain('ExponentPushToken[cene-phone]');
    expect(received.find((m) => m.to === 'ExponentPushToken[cene-phone]')).toEqual({
      to: 'ExponentPushToken[cene-phone]',
      data: { type: 'watered', plantId: fern.id },
      priority: 'high',
      contentAvailable: true,
    });
  });

  it('names the waterer by email when they have no display name', async () => {
    const { ana, cene, fern } = await flatWithAFern();
    await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));
    const { data: me } = await ana.client.auth.getUser();

    await waterPlant(ana.client, fern.id);
    await run();

    expect(webPush.state.received.map((m) => (m.payload as { body: string }).body)).toEqual([
      `Watered by ${me.user!.email}`,
    ]);
  });

  it('is not pushed to a browser whose Member had no Reminder for the Plant today', async () => {
    const { ana, bor, cene, fern } = await flatWithAFern();
    await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC', -1)); // yesterday's
    const [living] = (await admin.from('rooms').select('id')).data!;
    const basil = await createPlant(ana.client, {
      roomId: living.id,
      name: 'Basil',
      description: '',
      intervals: { summer: 3, winter: 6 },
      lastWateredAt: '2026-10-10T10:00:00Z',
    });
    await remindedOn(cene.id, basil.id, dayIn('UTC')); // another Plant's
    await remindedOn(bor.id, fern.id, dayIn('UTC')); // another Member's
    await run(); // the Basil's first Watering
    received = [];
    webPush.reset();

    await waterPlant(ana.client, fern.id);
    expect(await run()).toEqual({ sent: 3 });

    expect(webPush.state.received).toEqual([]);
  });

  it('is not pushed to the waterer’s own browser', async () => {
    const { cene, fern } = await flatWithAFern();
    await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));

    await waterPlant(cene.client, fern.id);
    await run();

    expect(webPush.state.received).toEqual([]);
  });

  it('forgets a browser whose subscription the push service says is gone', async () => {
    const { ana, cene, fern } = await flatWithAFern();
    const iphone = await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));
    webPush.state.gone.add(iphone);

    await waterPlant(ana.client, fern.id);
    await run();

    expect(await listMyDevices(cene.client)).toEqual([{ token: 'ExponentPushToken[cene-phone]', platform: 'android' }]);
  });

  it('counts a push that reached only a browser, and retries one that reached nothing', async () => {
    const { ana, bor, cene, fern } = await flatWithAFern();
    for (const member of [bor, cene]) {
      for (const { token } of await listMyDevices(member.client)) await admin.from('devices').delete().eq('token', token);
    }
    await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));
    await waterPlant(ana.client, fern.id);

    webPush.state.reachable = false;
    expect(await run()).toEqual({ sent: 0 });
    webPush.state.reachable = true;
    expect(await run()).toEqual({ sent: 1 });
    expect(await run()).toEqual({ sent: 0 });

    expect(webPush.state.received).toHaveLength(1);
  });

  /** Leaves Cene's iPhone as the only device the Fern's Watering by Ana goes to. */
  async function onlyCenesIphone({ bor, cene, fern }: Awaited<ReturnType<typeof flatWithAFern>>) {
    for (const member of [bor, cene]) {
      for (const { token } of await listMyDevices(member.client)) await admin.from('devices').delete().eq('token', token);
    }
    const iphone = await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));
    return iphone;
  }

  it('is dropped, not retried, when the push service refuses it', async () => {
    const flat = await flatWithAFern();
    const iphone = await onlyCenesIphone(flat);
    webPush.state.refusing.add(iphone);
    await waterPlant(flat.ana.client, flat.fern.id);

    expect(await run()).toEqual({ sent: 0 });
    webPush.state.refusing.delete(iphone);
    expect(await run()).toEqual({ sent: 0 });

    expect(webPush.state.received).toEqual([]);
    // A refusal isn't a gone subscription: the browser stays registered.
    expect(await listMyDevices(flat.cene.client)).toEqual([{ token: iphone, platform: 'web' }]);
  });

  it('leaves browsers out, without retrying, while Web Push has no VAPID keys', async () => {
    const flat = await flatWithAFern();
    await onlyCenesIphone(flat);
    await waterPlant(flat.ana.client, flat.fern.id);

    expect(await run({ withVapid: false })).toEqual({ sent: 0 });
    expect(await run()).toEqual({ sent: 0 });

    expect(webPush.state.received).toEqual([]);
  });

  it('still retries an unreachable Expo push while Web Push has no VAPID keys', async () => {
    const { ana, cene, fern } = await flatWithAFern();
    await cenesIphone(cene);
    await remindedOn(cene.id, fern.id, dayIn('UTC'));
    await waterPlant(ana.client, fern.id);

    expoAnswers = 503;
    expect(await run({ withVapid: false })).toEqual({ sent: 0 });
    expoAnswers = 200;
    expect(await run({ withVapid: false })).toEqual({ sent: 3 });
  });
});
