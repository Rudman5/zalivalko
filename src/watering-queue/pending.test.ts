import { describe, expect, it } from 'vitest';

import type { Watering } from '../data/waterings.ts';
import { withPending, withPendingHistory } from './pending.ts';

const ana = 'ana';
const fromServer = { id: 's1', wateredAt: '2026-10-10T12:00:00.000Z', memberId: 'bor' };
type Plant = { id: string; name: string; lastWatering: Watering | null; previousWatering: Watering | null };
const monstera: Plant = { id: 'monstera', name: 'Big monstera', lastWatering: fromServer, previousWatering: null };
const fern: Plant = { id: 'fern', name: 'Fern', lastWatering: fromServer, previousWatering: null };
const tap = (id: string, plantId: string, wateredAt: string) => ({ id, plantId, memberId: ana, wateredAt });

describe('a Plant with a Watered tap the server does not have yet', () => {
  it('shows the tap as its last Watering, and the one before as the previous', () => {
    const pending = [tap('p1', 'monstera', '2026-10-20T07:00:00.000Z')];

    expect(withPending([monstera, fern], pending)).toEqual([
      {
        ...monstera,
        lastWatering: { id: 'p1', wateredAt: '2026-10-20T07:00:00.000Z', memberId: ana },
        previousWatering: fromServer,
      },
      fern,
    ]);
  });

  it('with two taps shows the newer as last and the older as previous', () => {
    const pending = [tap('p1', 'monstera', '2026-10-20T07:00:00.000Z'), tap('p2', 'monstera', '2026-10-20T08:00:00.000Z')];

    const [shown] = withPending([monstera], pending);

    expect(shown.lastWatering?.id).toBe('p2');
    expect(shown.previousWatering?.id).toBe('p1');
  });

  it('is shown once when the server already has the tap', () => {
    const recorded = { id: 'p1', wateredAt: '2026-10-20T07:00:00.000Z', memberId: ana };
    const plant = { ...monstera, lastWatering: recorded, previousWatering: fromServer };

    expect(withPending([plant], [tap('p1', 'monstera', recorded.wateredAt)])).toEqual([plant]);
  });

  it('lists the tap first in its Watering history', () => {
    const pending = [tap('p1', 'monstera', '2026-10-20T07:00:00.000Z'), tap('x', 'fern', '2026-10-20T07:00:00.000Z')];

    expect(withPendingHistory('monstera', [fromServer], pending)).toEqual([
      { id: 'p1', wateredAt: '2026-10-20T07:00:00.000Z', memberId: ana },
      fromServer,
    ]);
  });
});
