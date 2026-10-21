import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createWateringQueue, type QueuedWatering, type QueueStorage, type SendResult } from './queue.ts';

/** What the phone keeps across app restarts. */
function deviceStorage(): QueueStorage & { saved: string | null } {
  return {
    saved: null,
    async read() {
      return this.saved;
    },
    async write(value) {
      this.saved = value;
    },
  };
}

/** The server, reachable or not. Records what it received. */
function server() {
  const received: QueuedWatering[] = [];
  const s = {
    online: true,
    refuse: new Set<string>(),
    received,
    async send(watering: QueuedWatering): Promise<SendResult> {
      if (!s.online) throw new TypeError('Network request failed');
      received.push(watering);
      return s.refuse.has(watering.plantId) ? 'refused' : 'recorded';
    },
  };
  return s;
}

let ids = 0;
function setUp(storage = deviceStorage(), backend = server()) {
  const queue = createWateringQueue({
    storage,
    send: (w) => backend.send(w),
    newId: () => `w${++ids}`,
    now: () => new Date('2026-10-20T07:00:00.000Z'),
  });
  return { queue, storage, backend };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a Watered tap', () => {
  it('is pending at once, then sent with its id, tap time and Member, and no longer pending', async () => {
    const { queue, backend } = setUp();

    const watering = await queue.water('monstera', 'ana');

    expect(watering).toEqual({
      id: expect.any(String),
      plantId: 'monstera',
      memberId: 'ana',
      wateredAt: '2026-10-20T07:00:00.000Z',
    });
    await vi.runAllTimersAsync();
    expect(backend.received).toEqual([watering]);
    expect(queue.pending()).toEqual([]);
  });

  it('made offline stays pending, and is sent once when the server can be reached again', async () => {
    const backend = server();
    backend.online = false;
    const { queue } = setUp(undefined, backend);

    const watering = await queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(queue.pending()).toEqual([watering]);

    backend.online = true;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(backend.received).toEqual([watering]);
    expect(queue.pending()).toEqual([]);
  });

  it('is sent straight away when asked to, e.g. when the app comes back to the foreground', async () => {
    const backend = server();
    backend.online = false;
    const { queue } = setUp(undefined, backend);
    const watering = await queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(0);

    backend.online = true;
    await queue.flush();

    expect(backend.received).toEqual([watering]);
    expect(queue.pending()).toEqual([]);
  });
});

describe('after the app restarts', () => {
  it('the taps saved before are pending again and sent', async () => {
    const storage = deviceStorage();
    const offline = server();
    offline.online = false;
    const before = setUp(storage, offline).queue;
    const first = await before.water('monstera', 'ana');
    const second = await before.water('fern', 'ana');
    await vi.advanceTimersByTimeAsync(0);

    // The app is closed and opened again, with a connection.
    const backend = server();
    backend.online = false;
    const { queue } = setUp(storage, backend);
    await queue.loaded;
    expect(queue.pending()).toEqual([first, second]);
    backend.online = true;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(backend.received).toEqual([first, second]);
    expect(queue.pending()).toEqual([]);
  });

  it('a tap made before the saved ones were read is kept with them', async () => {
    const storage = deviceStorage();
    const offline = server();
    offline.online = false;
    const earlier = await setUp(storage, offline).queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(0);

    const { queue, backend } = setUp(storage);
    const later = await queue.water('fern', 'ana');
    await vi.advanceTimersByTimeAsync(60_000);

    expect(backend.received).toEqual([earlier, later]);
  });

  it('a tap that was being sent when the app closed is sent again with the same id', async () => {
    const storage = deviceStorage();
    const closing = createWateringQueue({
      storage,
      // The app is closed before the server answers.
      send: () => new Promise(() => {}),
    });
    const watering = await closing.water('monstera', 'ana');

    const { queue, backend } = setUp(storage);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(backend.received).toEqual([watering]);
    expect(queue.pending()).toEqual([]);
  });
});

describe('a tap the server refuses (its Plant was deleted meanwhile)', () => {
  it('is dropped instead of being sent again, and the taps after it are still sent', async () => {
    const backend = server();
    backend.refuse.add('deleted');
    const { queue } = setUp(undefined, backend);

    const refused = await queue.water('deleted', 'ana');
    const kept = await queue.water('fern', 'ana');
    await vi.advanceTimersByTimeAsync(60_000);

    expect(backend.received).toEqual([refused, kept]);
    expect(queue.pending()).toEqual([]);
  });
});

describe('undoing a tap (Not watered, or the toast’s Undo)', () => {
  it('before it was sent removes it from the device, and it is never sent', async () => {
    const backend = server();
    backend.online = false;
    const storage = deviceStorage();
    const { queue } = setUp(storage, backend);
    const mistake = await queue.water('monstera', 'ana');

    expect(await queue.cancel(mistake.id)).toBe('cancelled');
    backend.online = true;
    await queue.flush();

    expect(queue.pending()).toEqual([]);
    expect(backend.received).toEqual([]);
    await setUp(storage, backend).queue.loaded;
    await vi.advanceTimersByTimeAsync(0);
    expect(backend.received).toEqual([]);
  });

  it('after it was sent says so, so the app undoes it on the server', async () => {
    const { queue } = setUp();
    const watering = await queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(0);

    expect(await queue.cancel(watering.id)).toBe('sent');
  });

  it('while it is being sent waits for the server, then says it was sent', async () => {
    let answer: (result: SendResult) => void = () => {};
    const sent: QueuedWatering[] = [];
    const queue = createWateringQueue({
      storage: deviceStorage(),
      send: (w) => {
        sent.push(w);
        return new Promise((resolve) => (answer = resolve));
      },
    });
    const watering = await queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual([watering]);

    const cancelling = queue.cancel(watering.id);
    answer('recorded');

    expect(await cancelling).toBe('sent');
    expect(queue.pending()).toEqual([]);
  });
});

describe('listeners', () => {
  it('hear about every change to the pending taps, until they stop listening', async () => {
    const { queue } = setUp();
    const heard: number[] = [];
    const stopListening = queue.subscribe(() => heard.push(queue.pending().length));

    await queue.water('monstera', 'ana');
    await vi.advanceTimersByTimeAsync(0);
    stopListening();
    await queue.water('fern', 'ana');
    await vi.advanceTimersByTimeAsync(0);

    expect(heard).toEqual([1, 0]);
  });
});
