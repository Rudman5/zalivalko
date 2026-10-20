import { describe, expect, it } from 'vitest';

import {
  handleReminderAction,
  TOMORROW_ACTION,
  WATERED_ACTION,
  type ReminderActionDevice,
  type ReminderActionResponse,
} from './reminder-actions.ts';

/** A device where Ana is signed in, recording what the action did. */
function device(overrides: Partial<ReminderActionDevice> = {}) {
  const did: string[] = [];
  const fake: ReminderActionDevice = {
    signedInMember: async () => 'ana',
    queueWatering: async (plantId, memberId) => void did.push(`queued ${plantId} for ${memberId}`),
    sendQueuedWaterings: async () => void did.push('sent queue'),
    snooze: async (plantId, through) => void did.push(`snoozed ${plantId} through ${through}`),
    dismiss: async (notificationId) => void did.push(`dismissed ${notificationId}`),
    now: () => new Date('2026-10-27T18:05:00Z'),
    timeZone: () => 'Europe/Ljubljana',
    ...overrides,
  };
  return { fake, did };
}

function tap(actionIdentifier: string, data: unknown = { type: 'reminder', plantId: 'fern' }): ReminderActionResponse {
  return { actionIdentifier, notificationId: 'n1', data };
}

describe('Watered on a Reminder', () => {
  it('queues a Watering by the signed-in Member, dismisses the Reminder, then sends the queue', async () => {
    const { fake, did } = device();

    expect(await handleReminderAction(tap(WATERED_ACTION), fake)).toBe('watered');

    expect(did).toEqual(['queued fern for ana', 'dismissed n1', 'sent queue']);
  });

  it('keeps the Watering queued for later when offline', async () => {
    const { fake, did } = device({
      sendQueuedWaterings: async () => {
        throw new Error('Network request failed');
      },
    });

    expect(await handleReminderAction(tap(WATERED_ACTION), fake)).toBe('watered');

    expect(did).toEqual(['queued fern for ana', 'dismissed n1']);
  });

  it('records nothing and leaves the Reminder up when nobody is signed in', async () => {
    const { fake, did } = device({ signedInMember: async () => null });

    expect(await handleReminderAction(tap(WATERED_ACTION), fake)).toBe('ignored');

    expect(did).toEqual([]);
  });
});

describe('Tomorrow on a Reminder', () => {
  it('snoozes the Plant through today on the Member’s clock and dismisses the Reminder', async () => {
    const { fake, did } = device();

    expect(await handleReminderAction(tap(TOMORROW_ACTION), fake)).toBe('snoozed');

    expect(did).toEqual(['dismissed n1', 'snoozed fern through 2026-10-27']);
  });

  it('reads today on the device’s clock, not UTC', async () => {
    // 00:30 on 28 October in Ljubljana.
    const { fake, did } = device({ now: () => new Date('2026-10-27T23:30:00Z') });

    await handleReminderAction(tap(TOMORROW_ACTION), fake);

    expect(did).toContain('snoozed fern through 2026-10-28');
  });

  it('still dismisses the Reminder when the snooze can’t be sent', async () => {
    const { fake, did } = device({
      snooze: async () => {
        throw new Error('Network request failed');
      },
    });

    expect(await handleReminderAction(tap(TOMORROW_ACTION), fake)).toBe('snoozed');

    expect(did).toEqual(['dismissed n1']);
  });
});

describe('other notification responses', () => {
  it('ignores a tap on the Reminder itself, which opens the Plant instead', async () => {
    const { fake, did } = device();

    expect(await handleReminderAction(tap('expo.modules.notifications.actions.DEFAULT'), fake)).toBe('ignored');

    expect(did).toEqual([]);
  });

  it('ignores an action on a notification that is not a Reminder', async () => {
    const { fake, did } = device();

    expect(await handleReminderAction(tap(WATERED_ACTION, { type: 'digest' }), fake)).toBe('ignored');
    expect(await handleReminderAction(tap(WATERED_ACTION, null), fake)).toBe('ignored');

    expect(did).toEqual([]);
  });
});
