import type { Watering } from '../data/waterings.ts';
import type { QueuedWatering } from './queue.ts';

// Showing Watered taps that are still on the device as if the server had them, so a tap made
// offline moves the Plant on the screen straight away.

function toWatering(tap: QueuedWatering): Watering {
  return { id: tap.id, wateredAt: tap.wateredAt, memberId: tap.memberId };
}

/** Newest first, like the server's history. */
function newestFirst(a: Watering, b: Watering): number {
  return Date.parse(b.wateredAt) - Date.parse(a.wateredAt) || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0);
}

/** A Plant's Waterings from the server plus its pending taps, newest first. */
export function withPendingHistory(plantId: string, history: Watering[], pending: QueuedWatering[]): Watering[] {
  const known = new Set(history.map((w) => w.id));
  const taps = pending.filter((t) => t.plantId === plantId && !known.has(t.id)).map(toWatering);
  return taps.length === 0 ? history : [...taps, ...history].sort(newestFirst);
}

/** Plants as loaded from the server, with their last and previous Waterings including pending taps. */
export function withPending<
  P extends { id: string; lastWatering: Watering | null; previousWatering: Watering | null },
>(plants: P[], pending: QueuedWatering[]): P[] {
  if (pending.length === 0) return plants;
  return plants.map((plant) => {
    const loaded = [plant.lastWatering, plant.previousWatering].filter((w): w is Watering => w !== null);
    const all = withPendingHistory(plant.id, loaded, pending);
    if (all === loaded) return plant;
    return { ...plant, lastWatering: all[0] ?? null, previousWatering: all[1] ?? null };
  });
}
