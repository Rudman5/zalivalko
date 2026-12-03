import { describe, expect, it } from 'vitest';

import {
  asTapMessage,
  openFromTap,
  showPush,
  tapAddress,
  webNotification,
  type WebNotification,
  type WorkerNotifications,
  type WorkerWindow,
} from './web-worker.ts';

const reminder = { type: 'reminder', plantId: 'fern', day: '2026-10-27' };
const digest = { type: 'digest', plantIds: ['monstera', 'fern'], plantNames: ['Monstera', 'Fern'], day: '2026-10-27' };

describe('showing a Web Push', () => {
  it('shows a per-Plant Reminder tagged with its Plant, so a newer one replaces it', () => {
    expect(webNotification({ title: 'Water Fern', body: 'Due today', data: reminder })).toEqual({
      title: 'Water Fern',
      options: { body: 'Due today', tag: 'fern', data: reminder },
    });
  });

  it('shows a digest under one tag, so the next day’s replaces it', () => {
    expect(webNotification({ title: '2 Plants need water', body: 'Monstera, Fern', data: digest })).toEqual({
      title: '2 Plants need water',
      options: { body: 'Monstera, Fern', tag: 'digest', data: digest },
    });
  });

  it('still shows something for a push it can’t read, as iOS requires', () => {
    expect(webNotification('garbage')).toEqual({ title: 'Zalivalko', options: { body: '', data: null } });
    expect(webNotification({ body: 'no title' }).title).toBe('Zalivalko');
  });
});

/**
 * The worker's notifications, as a browser keeps them: showing one with a tag already shown
 * replaces it, and closing one takes it away.
 */
function notifications(shown: WebNotification[]) {
  let list = shown.map((n) => ({ ...n }));
  const fake: WorkerNotifications = {
    getNotifications: async () =>
      list.map((n) => ({ data: n.options.data, close: () => void (list = list.filter((m) => m !== n)) })),
    showNotification: async (title, options) => {
      list = [...list.filter((n) => !options.tag || n.options.tag !== options.tag), { title, options }];
    },
  };
  return { fake, shown: () => list };
}

const wateredFern = {
  title: 'Fern',
  body: 'Watered by Ana',
  data: { type: 'watered', plantId: 'fern', plantName: 'Fern', wateredBy: 'Ana' },
};

describe('a watered push on a browser', () => {
  it('replaces the Plant’s Reminder with who watered it', async () => {
    const basil = { type: 'reminder', plantId: 'basil', day: '2026-10-27' };
    const device = notifications([
      { title: 'Water Fern', options: { body: 'Living room · due today', tag: 'fern', data: reminder } },
      { title: 'Water Basil', options: { body: 'Kitchen · due today', tag: 'basil', data: basil } },
    ]);

    await showPush(wateredFern, device.fake);

    expect(device.shown()).toEqual([
      { title: 'Water Basil', options: { body: 'Kitchen · due today', tag: 'basil', data: basil } },
      { title: 'Fern', options: { body: 'Watered by Ana', tag: 'fern', data: wateredFern.data } },
    ]);
  });

  it('replaces the digest with one listing the Plants still due', async () => {
    const device = notifications([
      { title: '2 plants need water', options: { body: 'Monstera, Fern', tag: 'digest', data: digest } },
    ]);

    await showPush(wateredFern, device.fake);

    expect(device.shown()).toEqual([
      {
        title: '1 plant needs water', // glossary-ok: the digest's title, not the Agenda
        options: {
          body: 'Monstera',
          tag: 'digest',
          data: { type: 'digest', plantIds: ['monstera'], plantNames: ['Monstera'], day: '2026-10-27' },
        },
      },
    ]);
  });

  it('replaces a digest whose last Plant was watered with All watered', async () => {
    const lastOne = { type: 'digest', plantIds: ['fern'], plantNames: ['Fern'], day: '2026-10-27' };
    const device = notifications([{ title: '1 plant needs water', options: { body: 'Fern', tag: 'digest', data: lastOne } }]); // glossary-ok: the digest's title, not the Agenda

    await showPush(wateredFern, device.fake);

    expect(device.shown()).toEqual([
      { title: 'All watered', options: { body: 'Fern watered by Ana', tag: 'digest', data: wateredFern.data } },
    ]);
  });

  it('still shows who watered it when the Reminder was already dismissed, as iOS requires', async () => {
    const device = notifications([]);

    await showPush(wateredFern, device.fake);

    expect(device.shown()).toEqual([
      { title: 'Fern', options: { body: 'Watered by Ana', tag: 'fern', data: wateredFern.data } },
    ]);
  });

  it('shows a Reminder push as before', async () => {
    const device = notifications([]);

    await showPush({ title: 'Water Fern', body: 'Due today', data: reminder }, device.fake);

    expect(device.shown()).toEqual([{ title: 'Water Fern', options: { body: 'Due today', tag: 'fern', data: reminder } }]);
  });
});

describe('where a tap on a Web Push leads', () => {
  it('opens the Plant of a per-Plant Reminder', () => {
    expect(tapAddress(reminder)).toBe('/plants/fern');
  });

  it('opens the Agenda with Watered all for the digest’s Plants', () => {
    expect(tapAddress(digest)).toBe('/?wateredAll=monstera%2Cfern');
  });

  it('opens the Agenda for anything else', () => {
    expect(tapAddress(null)).toBe('/');
  });
});

/** The worker's windows: what is open, and what the tap did to them. */
function windows(open: string[]) {
  const did: string[] = [];
  const list: WorkerWindow[] = open.map((url) => ({
    url,
    focus: async () => void did.push(`focused ${url}`),
    postMessage: (message) => void did.push(`told ${url} ${JSON.stringify(message)}`),
  }));
  return {
    did,
    fake: {
      openWindows: async () => list,
      openWindow: async (address: string) => void did.push(`opened ${address}`),
    },
  };
}

describe('tapping a Web Push', () => {
  it('opens a window at the Plant when the app isn’t open', async () => {
    const { fake, did } = windows([]);

    await openFromTap(reminder, fake);

    expect(did).toEqual(['opened /plants/fern']);
  });

  it('focuses the open app and switches it to the Plant', async () => {
    const { fake, did } = windows(['https://zalivalko.netlify.app/settings']);

    await openFromTap(reminder, fake);

    expect(did).toEqual([
      'told https://zalivalko.netlify.app/settings {"type":"zalivalko.reminder-tap","destination":{"to":"plant","plantId":"fern"}}',
      'focused https://zalivalko.netlify.app/settings',
    ]);
  });

  it('switches the open app to the Agenda with the digest’s Plants', async () => {
    const { fake, did } = windows(['https://zalivalko.netlify.app/']);

    await openFromTap(digest, fake);

    expect(did[0]).toBe(
      'told https://zalivalko.netlify.app/ {"type":"zalivalko.reminder-tap","destination":{"to":"agenda","plantIds":["monstera","fern"]}}',
    );
  });

  it('only focuses the open app for a notification that leads nowhere', async () => {
    const { fake, did } = windows(['https://zalivalko.netlify.app/']);

    await openFromTap(null, fake);

    expect(did).toEqual(['focused https://zalivalko.netlify.app/']);
  });
});

describe('the app reading the worker’s message', () => {
  it('reads a tap message', () => {
    const message = { type: 'zalivalko.reminder-tap', destination: { to: 'plant', plantId: 'fern' } };
    expect(asTapMessage(message)).toEqual({ to: 'plant', plantId: 'fern' });
  });

  it('ignores anything else', () => {
    expect(asTapMessage({ type: 'other' })).toBeNull();
    expect(asTapMessage({ type: 'zalivalko.reminder-tap', destination: { to: 'nowhere' } })).toBeNull();
  });
});
