import { describe, expect, it } from 'vitest';

import type { Plant } from '../data/plants.ts';
import { agenda, DEFAULT_WINTER, localDay } from '../watering-rules/index.ts';
import { createOfflineAgenda, type AgendaData, type SnapshotStorage } from './snapshot.ts';

/** What the device keeps across app restarts. */
function deviceStorage(): SnapshotStorage & { saved: string | null } {
  const device = {
    saved: null as string | null,
    read: async () => device.saved,
    write: async (value: string) => {
      device.saved = value;
    },
    remove: async () => {
      device.saved = null;
    },
  };
  return device;
}

const ana = 'ana';
const bor = 'bor';

function plant(id: string, name: string, roomId: string, wateredAt: string, summer: number): Plant {
  return {
    id,
    roomId,
    name,
    description: '',
    descriptionSourceUrl: null,
    intervals: { summer, winter: summer * 2 },
    species: null,
    lastWatering: { id: `w-${id}`, wateredAt, memberId: bor },
    previousWatering: null,
    photoPath: null,
  };
}

const loaded: AgendaData = {
  householdName: 'Flat on Trubarjeva',
  winter: DEFAULT_WINTER,
  members: [
    { id: ana, email: 'ana@example.com', displayName: 'Ana', joinedAt: '2026-09-01T08:00:00.000Z' },
    { id: bor, email: 'bor@example.com', displayName: null, joinedAt: '2026-09-02T08:00:00.000Z' },
  ],
  rooms: [
    { id: 'living', name: 'Living room' },
    { id: 'balcony', name: 'Balcony' },
  ],
  plants: [
    plant('monstera', 'Big monstera', 'living', '2026-10-15T08:00:00.000Z', 7),
    plant('basil', 'Basil', 'balcony', '2026-10-19T08:00:00.000Z', 2),
  ],
};

describe('the last known Agenda', () => {
  it('saved after a load is read back for the same Member, also after the app restarts', async () => {
    const storage = deviceStorage();
    await createOfflineAgenda({ storage }).save(ana, loaded);

    const afterRestart = createOfflineAgenda({ storage });

    expect(await afterRestart.read(ana)).toEqual(loaded);
  });

  it('is never read for another Member signed in on the same device', async () => {
    const offline = createOfflineAgenda({ storage: deviceStorage() });
    await offline.save(ana, loaded);

    expect(await offline.read(bor)).toBeNull();
  });

  it('read on a later day is grouped by the Watering rules against that day', async () => {
    // Saved on 20 October.
    const storage = deviceStorage();
    await createOfflineAgenda({ storage }).save(ana, loaded);

    // Opened on 22 October with no signal.
    const lastKnown = await createOfflineAgenda({ storage }).read(ana);
    const rows = (lastKnown?.plants ?? []).map((p) => ({
      name: p.name,
      lastWateredOn: localDay(new Date(p.lastWatering?.wateredAt ?? ''), 'Europe/Ljubljana'),
      intervals: p.intervals,
    }));
    const groups = agenda(rows, '2026-10-22', lastKnown?.winter ?? DEFAULT_WINTER);

    // Watered 15 October every 7 days; Basil 19 October every 2 days.
    expect(groups.today.map((e) => e.plant.name)).toEqual(['Big monstera']);
    expect(groups.overdue.map((e) => [e.plant.name, e.status])).toEqual([
      ['Basil', { kind: 'overdue', days: 1 }],
    ]);
  });

  it('is gone once the Member signs out or leaves the Household, also after the app restarts', async () => {
    const storage = deviceStorage();
    const offline = createOfflineAgenda({ storage });
    await offline.save(ana, loaded);

    await offline.clear();

    expect(await offline.read(ana)).toBeNull();
    expect(await createOfflineAgenda({ storage }).read(ana)).toBeNull();
  });

  it('cleared while a save is still being written stays cleared', async () => {
    const storage = deviceStorage();
    let finishWrite = () => {};
    const written = new Promise<void>((resolve) => (finishWrite = resolve));
    const slow: SnapshotStorage = {
      read: () => storage.read(),
      write: async (value) => {
        await written;
        storage.saved = value;
      },
      remove: () => storage.remove(),
    };
    const offline = createOfflineAgenda({ storage: slow });

    const saving = offline.save(ana, loaded);
    const clearing = offline.clear();
    finishWrite();
    await Promise.all([saving, clearing]);

    expect(await offline.read(ana)).toBeNull();
  });

  it('keeps the Household’s Members, so who watered a Plant is named offline', async () => {
    const storage = deviceStorage();
    await createOfflineAgenda({ storage }).save(ana, loaded);

    const lastKnown = await createOfflineAgenda({ storage }).read(ana);

    expect(lastKnown?.members.map((m) => [m.id, m.displayName ?? m.email])).toEqual([
      [ana, 'Ana'],
      [bor, 'bor@example.com'],
    ]);
  });

  it('read from a copy saved before it kept the Members, has none rather than failing', async () => {
    const storage = deviceStorage();
    const { members: _, ...withoutMembers } = loaded;
    storage.saved = JSON.stringify({ memberId: ana, data: withoutMembers });

    expect(await createOfflineAgenda({ storage }).read(ana)).toEqual({ ...withoutMembers, members: [] });
  });

  it('is none when nothing was saved, or what was saved is unreadable', async () => {
    const storage = deviceStorage();
    expect(await createOfflineAgenda({ storage }).read(ana)).toBeNull();

    storage.saved = '{not json';
    expect(await createOfflineAgenda({ storage }).read(ana)).toBeNull();
  });
});
