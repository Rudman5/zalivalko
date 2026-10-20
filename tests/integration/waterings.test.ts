import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant, deletePlant, getPlant, type Plant } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { listWaterings, undoWatering, waterPlant, WateringError } from '../../src/data/waterings.ts';
import { DEFAULT_WINTER, dueDate } from '../../src/watering-rules/index.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

// Added having last been watered at midday UTC on 10 October, so it is 10 October in any
// European time zone. Every 7 days in summer: due 17 October.
const firstWateredAt = '2026-10-10T12:00:00.000Z';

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
    lastWateredAt: firstWateredAt,
  });
  return { ana, bor, monstera };
}

function dueDateOf(plant: Plant): string {
  const day = plant.lastWatering!.wateredAt.slice(0, 10);
  return dueDate(day, { summer: plant.summerIntervalDays, winter: plant.winterIntervalDays }, DEFAULT_WINTER);
}

describe('watering a Plant', () => {
  it('records a Watering by the Member who tapped, now, which every Member sees as the last one', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();
    const before = Date.now();

    const watering = await waterPlant(bor.client, monstera.id);

    expect(watering.memberId).toBe(bor.id);
    expect(Date.parse(watering.wateredAt)).toBeGreaterThanOrEqual(before - 5_000);
    expect(Date.parse(watering.wateredAt)).toBeLessThanOrEqual(Date.now() + 5_000);
    const seenByAna = await getPlant(ana.client, monstera.id);
    expect(seenByAna.lastWatering).toEqual(watering);
    expect(seenByAna.previousWatering).toMatchObject({ wateredAt: firstWateredAt, memberId: ana.id });
  });

  it('can be done any time, even twice in a day, and the history lists every Watering newest first', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();

    const first = await waterPlant(ana.client, monstera.id);
    const second = await waterPlant(bor.client, monstera.id);

    const history = await listWaterings(ana.client, monstera.id);
    expect(history).toEqual([
      second,
      first,
      expect.objectContaining({ wateredAt: firstWateredAt, memberId: ana.id }),
    ]);
  });

  it('refuses a Plant that no longer exists', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    await deletePlant(ana.client, monstera.id);

    await expect(waterPlant(ana.client, monstera.id)).rejects.toEqual(new WateringError('plant_not_found'));
  });
});

describe('sending a Watering saved on the device', () => {
  it('records it once, at the time it was tapped, however often it is sent', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();
    const tapped = { id: crypto.randomUUID(), wateredAt: '2026-10-12T08:30:00.000Z' };

    const first = await waterPlant(bor.client, monstera.id, tapped);
    // The answer was lost on the way back, so the queue sends it again.
    const again = await waterPlant(bor.client, monstera.id, tapped);

    expect(first).toEqual({ id: tapped.id, wateredAt: tapped.wateredAt, memberId: bor.id });
    expect(again).toEqual(first);
    expect(await listWaterings(ana.client, monstera.id)).toEqual([
      first,
      expect.objectContaining({ wateredAt: firstWateredAt }),
    ]);
  });

  it('records it as now when the phone’s clock is ahead', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const watering = await waterPlant(ana.client, monstera.id, { id: crypto.randomUUID(), wateredAt: tomorrow });

    expect(Date.parse(watering.wateredAt)).toBeLessThanOrEqual(Date.now() + 5_000);
  });

  it('refuses it when the Plant was deleted meanwhile', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    await deletePlant(ana.client, monstera.id);

    await expect(
      waterPlant(ana.client, monstera.id, { id: crypto.randomUUID(), wateredAt: new Date().toISOString() }),
    ).rejects.toEqual(new WateringError('plant_not_found'));
  });
});

describe('undoing the latest Watering', () => {
  it('removes only that Watering, and the Due date returns to its previous value', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();
    expect(dueDateOf(monstera)).toBe('2026-10-17');
    const mistake = await waterPlant(bor.client, monstera.id);
    expect(dueDateOf(await getPlant(ana.client, monstera.id))).not.toBe('2026-10-17');

    await undoWatering(bor.client, mistake.id);

    const plant = await getPlant(ana.client, monstera.id);
    expect(dueDateOf(plant)).toBe('2026-10-17');
    expect(plant.lastWatering).toMatchObject({ wateredAt: firstWateredAt, memberId: ana.id });
    expect(plant.previousWatering).toBeNull();
    expect(await listWaterings(ana.client, monstera.id)).toHaveLength(1);
  });

  it('can be done by any Member, not only the one who watered', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();
    const watering = await waterPlant(bor.client, monstera.id);

    await undoWatering(ana.client, watering.id);

    expect((await getPlant(bor.client, monstera.id)).lastWatering?.wateredAt).toBe(firstWateredAt);
  });

  it('removes one Watering even when undone twice (Not watered and the toast’s Undo)', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    const kept = await waterPlant(ana.client, monstera.id);
    const mistake = await waterPlant(ana.client, monstera.id);

    await undoWatering(ana.client, mistake.id);
    await expect(undoWatering(ana.client, mistake.id)).rejects.toEqual(
      new WateringError('watering_not_found'),
    );

    expect((await getPlant(ana.client, monstera.id)).lastWatering).toEqual(kept);
  });

  it('refuses a Watering that is not the latest', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    const older = await waterPlant(ana.client, monstera.id);
    const latest = await waterPlant(ana.client, monstera.id);

    await expect(undoWatering(ana.client, older.id)).rejects.toEqual(
      new WateringError('not_latest_watering'),
    );

    expect(await listWaterings(ana.client, monstera.id)).toEqual([
      latest,
      older,
      expect.objectContaining({ wateredAt: firstWateredAt }),
    ]);
  });

  it('refuses the Plant’s only Watering, which its Due date depends on', async () => {
    const { ana, monstera } = await flatWithAMonstera();

    await expect(undoWatering(ana.client, monstera.lastWatering!.id)).rejects.toEqual(
      new WateringError('only_watering'),
    );

    expect((await getPlant(ana.client, monstera.id)).lastWatering).toEqual(monstera.lastWatering);
  });
});

describe('another Household', () => {
  it('can neither see, record nor undo this Household’s Waterings', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    const watering = await waterPlant(ana.client, monstera.id);
    const eve = await signInAsNewPerson();
    await createHousehold(eve.client, 'Next door');

    expect(await listWaterings(eve.client, monstera.id)).toEqual([]);
    await expect(waterPlant(eve.client, monstera.id)).rejects.toEqual(new WateringError('plant_not_found'));
    await expect(undoWatering(eve.client, watering.id)).rejects.toEqual(
      new WateringError('watering_not_found'),
    );

    expect((await getPlant(ana.client, monstera.id)).lastWatering).toEqual(watering);
  });
});

describe('a Member', () => {
  it('cannot record a Watering credited to someone else', async () => {
    const { ana, bor, monstera } = await flatWithAMonstera();

    const { error } = await bor.client
      .from('waterings')
      .insert({ plant_id: monstera.id, member_id: ana.id });

    expect(error).not.toBeNull();
    expect(await listWaterings(ana.client, monstera.id)).toHaveLength(1);
  });

  it('cannot delete Waterings directly, only undo the latest', async () => {
    const { ana, monstera } = await flatWithAMonstera();
    await waterPlant(ana.client, monstera.id);

    await ana.client.from('waterings').delete().eq('plant_id', monstera.id);

    expect(await listWaterings(ana.client, monstera.id)).toHaveLength(2);
  });
});
