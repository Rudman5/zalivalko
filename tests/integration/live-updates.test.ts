import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { watchHousehold, type HouseholdChange } from '../../src/data/live.ts';
import { createPlant, updatePlant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { waterPlant } from '../../src/data/waterings.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length > 0) stops.pop()!();
});

/** Watches a Household as `client`, collecting the changes it hears about. */
async function watching(client: Parameters<typeof watchHousehold>[0], householdId: string) {
  const heard: HouseholdChange[] = [];
  await new Promise<void>((resolve, reject) => {
    const stop = watchHousehold(client, householdId, {
      onChange: (change) => heard.push(change),
      onStatus: (status) => {
        if (status === 'live') resolve();
        if (status === 'failed') reject(new Error('Could not subscribe'));
      },
    });
    stops.push(stop);
  });
  // Realtime needs a moment after subscribing before it delivers changes.
  await new Promise((resolve) => setTimeout(resolve, 500));
  return heard;
}

async function until(check: () => boolean, ms = 8_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function flatWithAMonstera() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const living = await createRoom(ana.client, 'Living room');
  const monstera = await createPlant(ana.client, {
    roomId: living.id,
    name: 'Big monstera',
    description: '',
    summerIntervalDays: 7,
    winterIntervalDays: 14,
    lastWateredAt: '2026-10-10T12:00:00.000Z',
  });
  return { ana, bor, flat, living, monstera };
}

describe('another Member’s screen', () => {
  it('hears about Waterings, new Plants and edits in its Household, but not in others', async () => {
    const { ana, bor, flat, living, monstera } = await flatWithAMonstera();
    const eve = await signInAsNewPerson();
    const nextDoor = await createHousehold(eve.client, 'Next door');
    const borHeard = await watching(bor.client, flat.id);
    // Eve tries to listen in on the Flat, and watches her own Household.
    const eveHeardOfFlat = await watching(eve.client, flat.id);
    const eveHeard = await watching(eve.client, nextDoor.id);

    // Realtime sets itself up on first use after Supabase starts, and misses changes until
    // then: warm it up.
    for (let attempt = 0; attempt < 10 && borHeard.length === 0; attempt++) {
      await waterPlant(ana.client, monstera.id);
      await until(() => borHeard.length > 0, 2_000);
    }
    borHeard.length = 0;

    await waterPlant(ana.client, monstera.id);
    await until(() => borHeard.some((c) => c.table === 'waterings'));
    await createPlant(ana.client, {
      roomId: living.id,
      name: 'Fern',
      description: '',
      summerIntervalDays: 3,
      winterIntervalDays: 6,
      lastWateredAt: '2026-10-10T12:00:00.000Z',
    });
    await until(() => borHeard.some((c) => c.table === 'plants' && c.event === 'INSERT'));
    await updatePlant(ana.client, monstera.id, {
      roomId: living.id,
      name: 'Huge monstera',
      description: '',
      summerIntervalDays: 7,
      winterIntervalDays: 14,
    });
    await until(() => borHeard.some((c) => c.table === 'plants' && c.event === 'UPDATE'));

    expect(borHeard).toEqual(
      expect.arrayContaining([
        { table: 'waterings', event: 'INSERT' },
        { table: 'plants', event: 'INSERT' },
        { table: 'plants', event: 'UPDATE' },
      ]),
    );
    expect(eveHeardOfFlat).toEqual([]);
    expect(eveHeard).toEqual([]);
  }, 60_000);
});
