import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold, setWinter } from '../../src/data/households.ts';
import { setPlantMuted, setRemindersPaused } from '../../src/data/mutes.ts';
import { createPlant } from '../../src/data/plants.ts';
import {
  listMyDevices,
  listMySnoozes,
  registerDevice,
  registerWebDevice,
  ReminderError,
  setMyReminderSettings,
  setMyReminderStyle,
  snoozeReminder,
} from '../../src/data/reminders.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { waterPlant } from '../../src/data/waterings.ts';
import { generateVapidKeys } from '../../supabase/functions/_shared/web-push.ts';
import { sendReminders, type PushMessage } from '../../supabase/functions/send-reminders/send.ts';
import { startFakeWebPush } from './fake-web-push.ts';
import { admin, localSupabase, resetData, signInAsNewPerson } from './helpers.ts';

// The send-reminders job, run here in Node with the secret key, as the Edge Function runs it,
// against a fake Expo push server and a fake Web Push service.

/** Expo's push endpoint, on a local port. Answers DeviceNotRegistered for `gone` tokens. */
let received: PushMessage[] = [];
let gone = new Set<string>();
/** Tokens Expo refuses a push for, with an error other than DeviceNotRegistered. */
let refusedTokens = new Set<string>();
/** 200 with a ticket per message, 503 (Expo down), or 400 (Expo refuses the whole request). */
let expoAnswers: 200 | 503 | 400 = 200;
let server: Server;
let pushUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (expoAnswers !== 200) {
        res.writeHead(expoAnswers).end();
        return;
      }
      const messages = JSON.parse(body) as PushMessage[];
      received.push(...messages);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          data: messages.map((m) =>
            gone.has(m.to)
              ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
              : refusedTokens.has(m.to)
                ? { status: 'error', message: 'too big', details: { error: 'MessageTooBig' } }
                : { status: 'ok', id: crypto.randomUUID() },
          ),
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  pushUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/--/api/v2/push/send`;
  vapid = { ...(await generateVapidKeys()), subject: 'mailto:plants@example.com' };
  webPush = await startFakeWebPush(vapid.publicKey);
});

// A test VAPID key pair, made for this run.
let vapid: { publicKey: string; privateKey: string; subject: string };
let webPush: Awaited<ReturnType<typeof startFakeWebPush>>;

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await webPush.close();
});

beforeEach(async () => {
  await resetData();
  received = [];
  gone = new Set();
  refusedTokens = new Set();
  expoAnswers = 200;
  webPush.reset();
});

afterEach(() => {
  // Every Web Push carried a VAPID authorisation the push service accepted.
  expect(webPush.state.refused).toEqual([]);
});

function run(now: string, { withVapid = true } = {}) {
  return sendReminders({
    db: admin,
    push: { expo: { url: pushUrl }, web: withVapid ? { vapid, fetch: webPush.fetch } : null },
    now,
  });
}

// Ana and Bor share a flat in Ljubljana and want their Reminders at 19:00 (17:00 UTC in
// mid October). The Fern was watered on 10 October and needs Watering every 3 days in summer (6 in winter): due on the
// 13th. The Cactus, watered the same day every 30 days, isn't due.
const dueDayEvening = '2026-10-13T17:30:00Z'; // 19:30 in Ljubljana (UTC+2 in summer time)
const nextEvening = '2026-10-14T17:30:00Z';

async function flatWithAFernDue() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  for (const member of [ana, bor]) {
    await setMyReminderSettings(member.client, { reminderTime: '19:00', timeZone: 'Europe/Ljubljana' });
  }
  const living = await createRoom(ana.client, 'Living room');
  const plant = (name: string, intervalDays: number) =>
    createPlant(ana.client, {
      roomId: living.id,
      name,
      description: '',
      intervals: { summer: intervalDays, winter: intervalDays * 2 },
      lastWateredAt: '2026-10-10T10:00:00Z',
    });
  const fern = await plant('Fern', 3);
  await plant('Cactus', 30);
  return { ana, bor, fern };
}

describe('the send-reminders job', () => {
  it('sends each Member a Reminder for each due Plant, to every device they registered', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-tablet]', platform: 'android' });
    await registerDevice(bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });

    expect(await run(dueDayEvening)).toEqual({ sent: 2 });

    expect(received.map((m) => m.to).sort()).toEqual([
      'ExponentPushToken[ana-phone]',
      'ExponentPushToken[ana-tablet]',
      'ExponentPushToken[bor-phone]',
    ]);
    for (const message of received) {
      expect(message).toMatchObject({
        title: 'Water Fern',
        body: 'Living room · due today',
        data: { type: 'reminder', plantId: fern.id, day: '2026-10-13' },
        categoryId: 'reminder',
        channelId: 'reminders',
      });
    }
  });

  it('uses the Household’s own Winter dates', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    // With Winter from 1 October, the Fern's winter Watering interval (6 days) applies: due the 16th.
    await setWinter(ana.client, { start: { month: 10, day: 1 }, end: { month: 3, day: 31 } });

    await run(dueDayEvening);
    expect(received).toEqual([]);
    await run('2026-10-16T17:30:00Z');
    expect(received.map((m) => m.body)).toEqual(['Living room · due today']);
  });

  it('sends nothing before a Member’s Reminder time', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });

    await run('2026-10-13T16:59:00Z'); // 18:59 in Ljubljana

    expect(received).toEqual([]);
  });

  it('does not send the same Reminder twice in a day, even from overlapping runs', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });

    await Promise.all([run(dueDayEvening), run(dueDayEvening)]);
    await run('2026-10-13T21:00:00Z');

    expect(received).toHaveLength(1);
  });

  it('reminds again the next day while the Plant stays unwatered', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });

    await run(dueDayEvening);
    await run(nextEvening);

    expect(received.map((m) => m.body)).toEqual(['Living room · due today', 'Living room · 1 day overdue']);
  });

  it('stops reminding once someone waters the Plant', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await waterPlant(bor.client, fern.id); // now, which is after the 14th

    await run(nextEvening);

    expect(received).toEqual([]);
  });

  it('tries again on the next run when Expo push could not be reached', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    expoAnswers = 503;
    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    expoAnswers = 200;
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 1 });
    expect(received).toHaveLength(1);
  });

  it('does not try again when Expo push refuses the request', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    expoAnswers = 400;
    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    expoAnswers = 200;
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 0 });
    expect(received).toEqual([]);
  });

  it('does not try again when Expo push refuses the Reminder, and keeps the device', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    refusedTokens.add('ExponentPushToken[ana-phone]');
    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    refusedTokens = new Set();
    received = [];
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 0 });
    expect(received).toEqual([]);
    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana-phone]', platform: 'android' }]);
  });

  it('forgets a device that Expo says is no longer registered', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[uninstalled]', platform: 'android' });
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    gone.add('ExponentPushToken[uninstalled]');

    await run(dueDayEvening);

    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana-phone]', platform: 'android' }]);
  });
});

describe('the send-reminders job with Mutes and paused Reminders', () => {
  async function bothWithPhones() {
    const flat = await flatWithAFernDue();
    await registerDevice(flat.ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await registerDevice(flat.bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });
    return flat;
  }

  it('does not remind a Member of a Plant they Muted, but still reminds the others', async () => {
    const { bor, fern } = await bothWithPhones();
    await setPlantMuted(bor.client, fern.id, true);

    await run(dueDayEvening);

    expect(received.map((m) => m.to)).toEqual(['ExponentPushToken[ana-phone]']);
  });

  it('sends nothing to a Member who paused their Reminders until they resume', async () => {
    const { ana } = await bothWithPhones();
    await setRemindersPaused(ana.client, true);

    await run(dueDayEvening);
    expect(received.map((m) => m.to)).toEqual(['ExponentPushToken[bor-phone]']);

    await setRemindersPaused(ana.client, false);
    received = [];
    await run(nextEvening);
    expect(received.map((m) => m.to).sort()).toEqual(['ExponentPushToken[ana-phone]', 'ExponentPushToken[bor-phone]']);
  });
});

describe('Tomorrow on a Reminder (a snooze)', () => {
  it('skips only that Member’s Reminder for the Plant until their Reminder time the next day', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await registerDevice(bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });
    await run(dueDayEvening);
    received = [];

    // The next morning, Ana taps Tomorrow on the Fern's Reminder still on her screen.
    await snoozeReminder(ana.client, fern.id, '2026-10-14');
    await run(nextEvening);
    expect(received.map((m) => m.to)).toEqual(['ExponentPushToken[bor-phone]']);

    received = [];
    await run('2026-10-15T17:30:00Z');
    expect(received.map((m) => m.to).sort()).toEqual(['ExponentPushToken[ana-phone]', 'ExponentPushToken[bor-phone]']);
  });

  it('is seen only by the Member who snoozed', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();

    await snoozeReminder(ana.client, fern.id, '2026-10-14');
    // Tapping Tomorrow again later moves it on.
    await snoozeReminder(ana.client, fern.id, '2026-10-15');

    expect(await listMySnoozes(ana.client)).toEqual([{ plantId: fern.id, through: '2026-10-15' }]);
    expect(await listMySnoozes(bor.client)).toEqual([]);
  });

  it('cannot be set on another Household’s Plant', async () => {
    const { fern } = await flatWithAFernDue();
    const eve = await signInAsNewPerson();
    await createHousehold(eve.client, 'Elsewhere');

    await expect(snoozeReminder(eve.client, fern.id, '2026-10-14')).rejects.toEqual(
      new ReminderError('plant_not_found'),
    );
    const { count } = await admin.from('reminder_snoozes').select('*', { count: 'exact', head: true });
    expect(count).toBe(0);
  });

  it('cannot be written directly, bypassing the checks', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();

    const { error } = await ana.client
      .from('reminder_snoozes')
      .insert({ member_id: bor.id, plant_id: fern.id, through: '2026-10-20' });

    expect(error).not.toBeNull();
    expect(await listMySnoozes(bor.client)).toEqual([]);
  });
});

describe('the send-reminders job for a Member who chose the digest', () => {
  // The Basil, watered the same day every 3 days, is due with the Fern.
  async function flatWithFernAndBasilDue() {
    const flat = await flatWithAFernDue();
    const [living] = (await admin.from('rooms').select('id')).data!;
    const basil = await createPlant(flat.ana.client, {
      roomId: living.id,
      name: 'Basil',
      description: '',
      intervals: { summer: 3, winter: 6 },
      lastWateredAt: '2026-10-10T10:00:00Z',
    });
    await registerDevice(flat.ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await registerDevice(flat.bor.client, { token: 'ExponentPushToken[bor-phone]', platform: 'android' });
    await setMyReminderStyle(flat.ana.client, 'digest');
    return { ...flat, basil };
  }

  it('sends them one digest listing every due Plant, with Watered all, while others get one per Plant', async () => {
    const { fern, basil } = await flatWithFernAndBasilDue();

    expect(await run(dueDayEvening)).toEqual({ sent: 3 });

    const toAna = received.filter((m) => m.to === 'ExponentPushToken[ana-phone]');
    expect(toAna).toEqual([
      expect.objectContaining({
        title: '2 plants need water',
        body: 'Basil, Fern',
        data: { type: 'digest', plantIds: [basil.id, fern.id], plantNames: ['Basil', 'Fern'], day: '2026-10-13' },
        categoryId: 'digest',
        channelId: 'reminders',
      }),
    ]);
    expect(received.filter((m) => m.to === 'ExponentPushToken[bor-phone]').map((m) => m.title)).toEqual([
      'Water Basil',
      'Water Fern',
    ]);
  });

  it('says so when only one Plant needs water', async () => { // glossary-ok: a Plant needing water, not the Agenda
    const { ana, fern } = await flatWithFernAndBasilDue();
    await setPlantMuted(ana.client, (await admin.from('plants').select('id').eq('name', 'Basil').single()).data!.id, true);

    await run(dueDayEvening);

    expect(received.find((m) => m.to === 'ExponentPushToken[ana-phone]')).toMatchObject({
      title: '1 plant needs water', // glossary-ok: the Reminder's text
      body: 'Fern',
      data: { type: 'digest', plantIds: [fern.id] },
    });
  });

  it('sends the digest once a day, and again the next day while Plants stay unwatered', async () => {
    const { bor, basil } = await flatWithFernAndBasilDue();

    await Promise.all([run(dueDayEvening), run(dueDayEvening)]);
    await run('2026-10-13T21:00:00Z');
    expect(received.filter((m) => m.to === 'ExponentPushToken[ana-phone]')).toHaveLength(1);

    received = [];
    await waterPlant(bor.client, basil.id);
    await run(nextEvening);
    expect(received.find((m) => m.to === 'ExponentPushToken[ana-phone]')).toMatchObject({
      title: '1 plant needs water', // glossary-ok: the Reminder's text
      body: 'Fern',
    });
  });

  it('holds a Plant that becomes due after today’s digest for tomorrow’s', async () => {
    const { ana, fern, basil } = await flatWithFernAndBasilDue();
    await run(dueDayEvening);
    const [living] = (await admin.from('rooms').select('id')).data!;
    const cactus = await createPlant(ana.client, {
      roomId: living.id,
      name: 'Cactus too',
      description: '',
      intervals: { summer: 1, winter: 1 },
      lastWateredAt: '2026-10-10T10:00:00Z',
    });

    received = [];
    await run('2026-10-13T20:00:00Z');
    expect(received.filter((m) => m.to === 'ExponentPushToken[ana-phone]')).toEqual([]);

    await run(nextEvening);
    expect(received.find((m) => m.to === 'ExponentPushToken[ana-phone]')?.data).toMatchObject({
      plantIds: [basil.id, cactus.id, fern.id],
    });
  });

  it('tries the whole digest again on the next run when Expo push could not be reached', async () => {
    await flatWithFernAndBasilDue();
    expoAnswers = 503;
    await run(dueDayEvening);

    expoAnswers = 200;
    await run('2026-10-13T17:35:00Z');
    expect(received.find((m) => m.to === 'ExponentPushToken[ana-phone]')?.body).toBe('Basil, Fern');
  });
});

describe('the send-reminders job for browsers', () => {
  /** Ana's iPhone web app, subscribed with the fake push service and registered. */
  async function anasIphone(ana: { client: Parameters<typeof registerWebDevice>[0] }) {
    const browser = await webPush.subscribe('ana-iphone');
    const { endpoint, p256dh, auth } = browser.subscription;
    await registerWebDevice(ana.client, { endpoint, keys: { p256dh, auth } });
    return endpoint;
  }

  it('sends a browser the Member’s per-Plant Reminders, with the same data as on Android', async () => {
    const { ana, fern } = await flatWithAFernDue();
    const iphone = await anasIphone(ana);

    expect(await run(dueDayEvening)).toEqual({ sent: 1 });

    expect(webPush.state.received).toEqual([
      {
        endpoint: iphone,
        payload: {
          title: 'Water Fern',
          body: 'Living room · due today',
          data: { type: 'reminder', plantId: fern.id, day: '2026-10-13' },
        },
      },
    ]);
  });

  it('sends a browser the digest when the Member chose it', async () => {
    const { ana, fern } = await flatWithAFernDue();
    const [living] = (await admin.from('rooms').select('id')).data!;
    const basil = await createPlant(ana.client, {
      roomId: living.id,
      name: 'Basil',
      description: '',
      intervals: { summer: 3, winter: 6 },
      lastWateredAt: '2026-10-10T10:00:00Z',
    });
    await setMyReminderStyle(ana.client, 'digest');
    const iphone = await anasIphone(ana);

    await run(dueDayEvening);

    expect(webPush.state.received).toEqual([
      {
        endpoint: iphone,
        payload: {
          title: '2 plants need water',
          body: 'Basil, Fern',
          data: { type: 'digest', plantIds: [basil.id, fern.id], plantNames: ['Basil', 'Fern'], day: '2026-10-13' },
        },
      },
    ]);
  });

  it('sends a Member with an Android phone and a browser the Reminder on both, counted once', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await anasIphone(ana);

    expect(await run(dueDayEvening)).toEqual({ sent: 1 });

    expect(received.map((m) => [m.to, m.title])).toEqual([['ExponentPushToken[ana-phone]', 'Water Fern']]);
    expect(webPush.state.received.map((m) => (m.payload as { title: string }).title)).toEqual(['Water Fern']);
  });

  it('holds Mutes and paused Reminders for browsers', async () => {
    const { ana, bor, fern } = await flatWithAFernDue();
    await anasIphone(ana);
    const borsBrowser = await webPush.subscribe('bor-laptop');
    const { endpoint, p256dh, auth } = borsBrowser.subscription;
    await registerWebDevice(bor.client, { endpoint, keys: { p256dh, auth } });
    await setPlantMuted(ana.client, fern.id, true);
    await setRemindersPaused(bor.client, true);

    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    expect(webPush.state.received).toEqual([]);
  });

  it('forgets a browser whose subscription the push service says is gone', async () => {
    const { ana } = await flatWithAFernDue();
    const iphone = await anasIphone(ana);
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    webPush.state.gone.add(iphone);

    await run(dueDayEvening);

    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana-phone]', platform: 'android' }]);
  });

  it('tries again on the next run when the push service could not be reached', async () => {
    const { ana } = await flatWithAFernDue();
    await anasIphone(ana);
    webPush.state.reachable = false;
    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    webPush.state.reachable = true;
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 1 });
    expect(webPush.state.received).toHaveLength(1);
    expect(await listMyDevices(ana.client)).toHaveLength(1);
  });

  it('counts a Reminder that reached the Android phone as sent, even if the browser’s push service was down', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await anasIphone(ana);
    webPush.state.reachable = false;

    expect(await run(dueDayEvening)).toEqual({ sent: 1 });
    webPush.state.reachable = true;
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 0 });
  });

  it('does not try again when the push service refuses the Reminder, and keeps the browser', async () => {
    const { ana } = await flatWithAFernDue();
    const iphone = await anasIphone(ana);
    webPush.state.refusing.add(iphone);
    expect(await run(dueDayEvening)).toEqual({ sent: 0 });

    webPush.state.refusing.delete(iphone);
    expect(await run('2026-10-13T17:35:00Z')).toEqual({ sent: 0 });
    expect(webPush.state.received).toEqual([]);
    expect(await listMyDevices(ana.client)).toEqual([{ token: iphone, platform: 'web' }]);
  });

  it('leaves browsers out while Web Push has no VAPID keys, still trying again an unreachable Expo push', async () => {
    const { ana } = await flatWithAFernDue();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana-phone]', platform: 'android' });
    await anasIphone(ana);
    expoAnswers = 503;
    expect(await run(dueDayEvening, { withVapid: false })).toEqual({ sent: 0 });

    expoAnswers = 200;
    expect(await run('2026-10-13T17:35:00Z', { withVapid: false })).toEqual({ sent: 1 });
    expect(webPush.state.received).toEqual([]);
  });
});

describe('the send-reminders Edge Function', () => {
  it('refuses a Member', async () => {
    const { ana } = await flatWithAFernDue();
    const { data } = await ana.client.auth.getSession();

    const response = await fetch(`${localSupabase.url}/functions/v1/send-reminders`, {
      method: 'POST',
      headers: { authorization: `Bearer ${data.session!.access_token}`, apikey: localSupabase.publishableKey },
    });

    expect(response.status).toBe(403);
  });
});
