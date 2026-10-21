import { describe, expect, it } from 'vitest';

import { dismissWateredReminders, isWateredPush, type WateredPushDevice } from './watered-push.ts';

/** A device showing these notifications, recording which it dismissed. */
function device(shown: { id: string; data: unknown }[]) {
  const dismissed: string[] = [];
  const presented: unknown[] = [];
  const fake: WateredPushDevice = {
    presentedNotifications: async () => shown,
    dismiss: async (id) => void dismissed.push(id),
    present: async (notification) => void presented.push(notification),
  };
  return { fake, dismissed, presented };
}

const shown = [
  { id: 'fern-today', data: { type: 'reminder', plantId: 'fern' } },
  { id: 'cactus-today', data: { type: 'reminder', plantId: 'cactus' } },
  { id: 'fern-yesterday', data: { type: 'reminder', plantId: 'fern' } },
  { id: 'other', data: null },
];

describe('a silent push that someone watered a Plant', () => {
  it('dismisses every displayed Reminder for that Plant and leaves the rest', async () => {
    const { fake, dismissed } = device(shown);

    // As Android hands it to the background task: the data as a JSON string.
    const payload = { notification: null, data: { dataString: '{"type":"watered","plantId":"fern"}' } };
    expect(await dismissWateredReminders(payload, fake)).toBe(2);

    expect(dismissed).toEqual(['fern-today', 'fern-yesterday']);
  });

  it('reads the data whichever way it arrives', async () => {
    for (const payload of [
      { data: { type: 'watered', plantId: 'fern' } }, // keys at the top level
      { request: { content: { data: { type: 'watered', plantId: 'fern' } } } }, // received with the app open
    ]) {
      const { fake, dismissed } = device(shown);
      await dismissWateredReminders(payload, fake);
      expect(dismissed).toEqual(['fern-today', 'fern-yesterday']);
    }
  });

  it('does nothing when no Reminder for the Plant is displayed, so a repeat is harmless', async () => {
    const { fake, dismissed } = device([{ id: 'cactus-today', data: { type: 'reminder', plantId: 'cactus' } }]);

    expect(await dismissWateredReminders({ data: { type: 'watered', plantId: 'fern' } }, fake)).toBe(0);

    expect(dismissed).toEqual([]);
  });

  it('ignores anything that is not a watered push', async () => {
    const { fake, dismissed } = device(shown);

    for (const payload of [
      { data: { type: 'reminder', plantId: 'fern' } },
      { data: { dataString: 'not json' } },
      { data: {} },
      null,
    ]) {
      expect(await dismissWateredReminders(payload, fake)).toBe(0);
    }

    expect(dismissed).toEqual([]);
  });
});

describe('a silent push that someone watered a Plant listed in a displayed digest', () => {
  const watered = { data: { type: 'watered', plantId: 'fern' } };

  it('dismisses the digest when that was its last Plant', async () => {
    const { fake, dismissed, presented } = device([
      { id: 'digest', data: { type: 'digest', plantIds: ['fern'], plantNames: ['Fern'], day: '2026-10-21' } },
    ]);

    expect(await dismissWateredReminders(watered, fake)).toBe(1);

    expect(dismissed).toEqual(['digest']);
    expect(presented).toEqual([]);
  });

  it('replaces the digest with one listing only the Plants still to water, for Watered all', async () => {
    const { fake, dismissed, presented } = device([
      {
        id: 'digest',
        data: { type: 'digest', plantIds: ['basil', 'fern', 'monstera'], plantNames: ['Basil', 'Fern', 'Monstera'], day: '2026-10-21' },
      },
      { id: 'cactus-today', data: { type: 'reminder', plantId: 'cactus' } },
    ]);

    expect(await dismissWateredReminders(watered, fake)).toBe(1);

    expect(dismissed).toEqual(['digest']);
    expect(presented).toEqual([
      {
        title: '2 plants need water',
        body: 'Basil, Monstera',
        data: { type: 'digest', plantIds: ['basil', 'monstera'], plantNames: ['Basil', 'Monstera'], day: '2026-10-21' },
        categoryIdentifier: 'digest',
      },
    ]);
  });

  it('leaves a digest that does not list the Plant alone', async () => {
    const { fake, dismissed, presented } = device([
      { id: 'digest', data: { type: 'digest', plantIds: ['basil'], plantNames: ['Basil'], day: '2026-10-21' } },
    ]);

    expect(await dismissWateredReminders(watered, fake)).toBe(0);

    expect(dismissed).toEqual([]);
    expect(presented).toEqual([]);
  });
});

describe('isWateredPush', () => {
  it('tells a watered push from a Reminder, so it is never shown', () => {
    expect(isWateredPush({ type: 'watered', plantId: 'fern' })).toBe(true);
    expect(isWateredPush({ type: 'reminder', plantId: 'fern' })).toBe(false);
    expect(isWateredPush(undefined)).toBe(false);
  });
});
