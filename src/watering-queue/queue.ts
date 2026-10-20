// The offline Watering queue: every Watered tap is saved on the device first, then sent to the
// server, and stays saved until the server has it. It knows nothing of React, Supabase or
// React Native: the app hands it a storage and a way to send, so it also works from a
// notification action while the app is in the background.

/** A Watered tap that the server may not have yet. */
export type QueuedWatering = {
  /** Generated on the device: sending it again records it once. */
  id: string;
  plantId: string;
  /** The Member who tapped. */
  memberId: string;
  /** When they tapped, as an ISO instant. */
  wateredAt: string;
};

/** Where the queue is kept across app restarts. */
export type QueueStorage = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
};

/**
 * What the server made of a Watering: recorded (now, or already before), or refused for good
 * (e.g. the Plant was deleted). Throw when it couldn't be reached, to try again later.
 */
export type SendResult = 'recorded' | 'refused';

export type WateringQueue = {
  /** Saves a tap on the device and starts sending it. Resolves once it's saved. */
  water(plantId: string, memberId: string): Promise<QueuedWatering>;
  /** The taps not yet sent, oldest first. Empty until the saved queue has been read. */
  pending(): QueuedWatering[];
  /**
   * Sends every pending tap now, oldest first, e.g. when the app comes back to the foreground
   * or the connection returns. Unsent taps are otherwise retried every few seconds, then up to
   * once a minute. Resolves when it has sent all it could.
   */
  flush(): Promise<void>;
  /**
   * Takes back a tap (Not watered, or Undo). 'cancelled': it was still on the device and now
   * never will be sent. 'sent': the server has it (or refused it), so undo it there. Waits if
   * it's being sent right now.
   */
  cancel(id: string): Promise<'cancelled' | 'sent'>;
  /** Calls `listener` whenever the pending taps change. Returns a function to stop. */
  subscribe(listener: () => void): () => void;
  /** Resolves once the taps saved before the app last closed have been read. */
  loaded: Promise<void>;
};

/** How long to wait before trying again after the 1st, 2nd, ... failed attempt. */
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];

export function createWateringQueue(options: {
  storage: QueueStorage;
  send: (watering: QueuedWatering) => Promise<SendResult>;
  newId?: () => string;
  now?: () => Date;
}): WateringQueue {
  const { storage, send } = options;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  let queued: QueuedWatering[] = [];
  let flight: Promise<void> | null = null;
  let failures = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** The tap being sent right now, and when that attempt is over. */
  let sending: { id: string; over: Promise<unknown> } | null = null;
  /** Writes in the order they were made, so an older list never overwrites a newer one. */
  let writing: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  const loaded = storage
    .read()
    .then(parse, () => [])
    .then((saved) => {
      queued = [...saved, ...queued];
      if (queued.length > 0) notify();
    });

  function save(): Promise<void> {
    const snapshot = JSON.stringify(queued);
    writing = writing.then(
      () => storage.write(snapshot),
      () => storage.write(snapshot),
    );
    return writing;
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  async function remove(id: string) {
    queued = queued.filter((w) => w.id !== id);
    notify();
    await save();
  }

  async function sendAll() {
    await loaded;
    while (queued.length > 0) {
      const next = queued[0];
      const attempt = send(next);
      sending = { id: next.id, over: attempt.catch(() => {}) };
      try {
        // Recorded, or refused for good (e.g. the Plant was deleted meanwhile): either way
        // there's nothing to send again.
        await attempt;
      } catch {
        // Not reachable: keep it, and try again later.
        sending = null;
        const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)];
        failures++;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void flush();
        }, delay);
        return;
      }
      failures = 0;
      await remove(next.id);
      sending = null;
    }
  }

  /** One sender at a time, so a tap is never sent twice at once. */
  function flush(): Promise<void> {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    flight ??= sendAll().finally(() => {
      flight = null;
      // A tap made just as the last one was sent.
      if (queued.length > 0 && !retryTimer) void flush();
    });
    return flight;
  }

  // Send what was left over from before the app last closed.
  void flush();

  return {
    async water(plantId, memberId) {
      const watering = { id: newId(), plantId, memberId, wateredAt: now().toISOString() };
      // Saving before the saved taps are read would lose them.
      await loaded;
      queued = [...queued, watering];
      notify();
      await save();
      void flush();
      return watering;
    },
    pending: () => queued,
    flush,
    async cancel(id) {
      await loaded;
      if (sending?.id === id) await sending.over;
      if (!queued.some((w) => w.id === id)) return 'sent';
      await remove(id);
      return 'cancelled';
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    loaded,
  };
}

function parse(saved: string | null): QueuedWatering[] {
  if (!saved) return [];
  try {
    const value: unknown = JSON.parse(saved);
    return Array.isArray(value) ? (value as QueuedWatering[]) : [];
  } catch {
    return [];
  }
}
