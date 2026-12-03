// The last known Agenda: a plain copy of what the Agenda last loaded, kept on the device so it
// can still be shown without a connection. Only the Agenda uses it. It knows nothing of React,
// Supabase or React Native: the app hands it a storage.

import type { Member } from '../data/households.ts';
import type { Plant } from '../data/plants.ts';
import type { Room } from '../data/rooms.ts';
import type { Winter } from '../watering-rules/index.ts';

/** What the Agenda shows, as loaded from the server. */
export type AgendaData = {
  householdName: string;
  winter: Winter;
  /** The Household's Members, so who watered a Plant (the Member themself, too) is named offline. */
  members: Member[];
  rooms: Room[];
  plants: Plant[];
};

/** Where the copy is kept across app restarts. */
export type SnapshotStorage = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  remove(): Promise<void>;
};

export type OfflineAgenda = {
  /** Keeps `data` as the Member's last known Agenda. Call after each successful load. */
  save(memberId: string, data: AgendaData): Promise<void>;
  /** The Member's last known Agenda, or null if this device has none for them. */
  read(memberId: string): Promise<AgendaData | null>;
  /** Deletes the copy, when the Member signs out or leaves the Household. */
  clear(): Promise<void>;
};

type Snapshot = { memberId: string; data: AgendaData };

export function createOfflineAgenda(options: { storage: SnapshotStorage }): OfflineAgenda {
  const { storage } = options;
  /** Writes and removals in the order they were made, so a late save never undoes a clear. */
  let last: Promise<void> = Promise.resolve();
  function inOrder(change: () => Promise<void>): Promise<void> {
    last = last.then(change, change);
    return last;
  }

  return {
    save(memberId, data) {
      const snapshot: Snapshot = { memberId, data };
      const value = JSON.stringify(snapshot);
      return inOrder(() => storage.write(value));
    },
    async read(memberId) {
      await last.catch(() => {});
      const snapshot = parse(await storage.read().catch(() => null));
      // Someone else signed in on this device: it's not theirs to see.
      if (snapshot?.memberId !== memberId) return null;
      // A copy saved before it kept the Members has none.
      return { ...snapshot.data, members: snapshot.data.members ?? [] };
    },
    clear() {
      return inOrder(() => storage.remove());
    },
  };
}

function parse(saved: string | null): Snapshot | null {
  if (!saved) return null;
  try {
    const value: unknown = JSON.parse(saved);
    return typeof value === 'object' && value !== null && 'memberId' in value && 'data' in value
      ? (value as Snapshot)
      : null;
  } catch {
    return null;
  }
}
