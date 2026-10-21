import { describe, expect, it } from 'vitest';
import { DEFAULT_WINTER, reminderPlan, type ReminderMember, type ReminderPlant } from './index.ts';

// Ana lives in Ljubljana (UTC+2 in summer time, UTC+1 from 25 October 2026) and wants her
// Reminders at 19:00.
const ana: ReminderMember = { id: 'ana', reminderTime: '19:00', timeZone: 'Europe/Ljubljana', sent: [] };

// Watered on 20 October at noon in Ljubljana, every 7 days in summer: due 27 October.
const monstera: ReminderPlant = {
  id: 'monstera',
  lastWateredAt: '2026-10-20T10:00:00Z',
  intervals: { summer: 7, winter: 14 },
};
// Watered on 25 October, every 3 days: due 28 October.
const basil: ReminderPlant = {
  id: 'basil',
  lastWateredAt: '2026-10-25T09:00:00Z',
  intervals: { summer: 3, winter: 6 },
};

function plan(now: string, members: ReminderMember[] = [ana], plants: ReminderPlant[] = [monstera, basil]) {
  return reminderPlan({ now, winter: DEFAULT_WINTER, plants, members }).map((r) => {
    if (r.kind !== 'plant') throw new Error(`expected a per-Plant Reminder, got a ${r.kind}`);
    return { member: r.memberId, plant: r.plant.id, day: r.day, status: r.status };
  });
}

describe('reminderPlan', () => {
  it('sends nothing on the Due date before the Member’s Reminder time', () => {
    // 18:59 in Ljubljana (UTC+1 after 25 October).
    expect(plan('2026-10-27T17:59:00Z')).toEqual([]);
  });

  it('reminds the Member of a Plant due today once their Reminder time has come', () => {
    // 19:00 in Ljubljana.
    expect(plan('2026-10-27T18:00:00Z')).toEqual([
      { member: 'ana', plant: 'monstera', day: '2026-10-27', status: { kind: 'today' } },
    ]);
  });

  it('still reminds them later that evening if the job runs late', () => {
    expect(plan('2026-10-27T22:30:00Z')).toEqual([
      { member: 'ana', plant: 'monstera', day: '2026-10-27', status: { kind: 'today' } },
    ]);
  });

  it('does not remind them of a Plant that is not due yet', () => {
    // Basil is due tomorrow.
    expect(plan('2026-10-27T18:00:00Z').map((r) => r.plant)).not.toContain('basil');
  });

  it('reads the Reminder time in the Member’s own time zone', () => {
    const bo: ReminderMember = { id: 'bo', reminderTime: '19:00', timeZone: 'America/New_York', sent: [] };
    // 19:00 in Ljubljana is 14:00 in New York: only Ana is reminded.
    expect(plan('2026-10-27T18:00:00Z', [ana, bo]).map((r) => r.member)).toEqual(['ana']);
    // 19:00 in New York (UTC-4) is past midnight in Ljubljana, where it's 28 October and
    // Basil is due too, but Ana's Reminder time hasn't come yet.
    expect(plan('2026-10-27T23:00:00Z', [ana, bo])).toEqual([
      { member: 'bo', plant: 'monstera', day: '2026-10-27', status: { kind: 'today' } },
    ]);
  });

  it('counts the Due date from the day of the last Watering in the Member’s time zone', () => {
    // 23:30 on 20 October in New York is already 21 October in Ljubljana.
    const lateWatering = { ...monstera, lastWateredAt: '2026-10-21T03:30:00Z' };
    const bo: ReminderMember = { id: 'bo', reminderTime: '19:00', timeZone: 'America/New_York', sent: [] };

    expect(plan('2026-10-27T23:00:00Z', [bo], [lateWatering]).map((r) => r.status)).toEqual([
      { kind: 'today' },
    ]);
    expect(plan('2026-10-27T18:00:00Z', [ana], [lateWatering])).toEqual([]);
  });

  it('does not send a Reminder already sent to the Member today', () => {
    const reminded = { ...ana, sent: [{ plantId: 'monstera', day: '2026-10-27' }] };
    expect(plan('2026-10-27T20:00:00Z', [reminded])).toEqual([]);
  });

  it('reminds again every day at the Reminder time while the Plant stays unwatered', () => {
    const remindedYesterday = { ...ana, sent: [{ plantId: 'monstera', day: '2026-10-27' }] };

    expect(plan('2026-10-28T17:59:00Z', [remindedYesterday])).toEqual([]);
    expect(plan('2026-10-28T18:00:00Z', [remindedYesterday])).toEqual([
      { member: 'ana', plant: 'monstera', day: '2026-10-28', status: { kind: 'overdue', days: 1 } },
      { member: 'ana', plant: 'basil', day: '2026-10-28', status: { kind: 'today' } },
    ]);
  });

  it('stops reminding once the Plant is watered', () => {
    const watered = { ...monstera, lastWateredAt: '2026-10-28T07:00:00Z' };
    expect(plan('2026-10-28T18:00:00Z', [ana], [watered])).toEqual([]);
  });

  it('reminds each Member separately, so one Member’s Reminder does not stop another’s', () => {
    const remindedAna = { ...ana, sent: [{ plantId: 'monstera', day: '2026-10-27' }] };
    const cene: ReminderMember = { id: 'cene', reminderTime: '08:30', timeZone: 'Europe/Ljubljana', sent: [] };

    expect(plan('2026-10-27T18:00:00Z', [remindedAna, cene])).toEqual([
      { member: 'cene', plant: 'monstera', day: '2026-10-27', status: { kind: 'today' } },
    ]);
  });

  it('uses the Reminder time on the local clock across a daylight-saving change', () => {
    // Summer time in Ljubljana (UTC+2) on 24 October: 19:00 is 17:00 UTC.
    const dueSaturday = { ...monstera, lastWateredAt: '2026-10-17T10:00:00Z' };
    expect(plan('2026-10-24T16:59:00Z', [ana], [dueSaturday])).toEqual([]);
    expect(plan('2026-10-24T17:00:00Z', [ana], [dueSaturday]).map((r) => r.day)).toEqual(['2026-10-24']);
  });

  describe('Tomorrow (a snooze)', () => {
    // Ana tapped Tomorrow on the Monstera's Reminder on 27 October.
    const snoozed: ReminderMember = {
      ...ana,
      snoozes: [{ plantId: 'monstera', through: '2026-10-27' }],
    };

    it('skips the snoozed Plant for that Member for the rest of the day', () => {
      expect(plan('2026-10-27T18:00:00Z', [snoozed])).toEqual([]);
      expect(plan('2026-10-27T22:59:00Z', [snoozed])).toEqual([]);
    });

    it('reminds them again at their Reminder time the next day', () => {
      expect(plan('2026-10-28T17:59:00Z', [snoozed])).toEqual([]);
      expect(plan('2026-10-28T18:00:00Z', [snoozed]).map((r) => r.plant)).toEqual(['monstera', 'basil']);
    });

    it('delays only that Plant', () => {
      const snoozedBasil = { ...ana, snoozes: [{ plantId: 'basil', through: '2026-10-28' }] };
      expect(plan('2026-10-28T18:00:00Z', [snoozedBasil]).map((r) => r.plant)).toEqual(['monstera']);
    });

    it('does not delay other Members’ Reminders', () => {
      const cene: ReminderMember = { id: 'cene', reminderTime: '19:00', timeZone: 'Europe/Ljubljana', sent: [] };
      expect(plan('2026-10-27T18:00:00Z', [snoozed, cene])).toEqual([
        { member: 'cene', plant: 'monstera', day: '2026-10-27', status: { kind: 'today' } },
      ]);
    });

    it('skips the same day’s Reminder time when tapped in the morning on yesterday’s Reminder', () => {
      // Tapped at 08:00 on 28 October, on the 27th's Reminder still on the screen.
      const morningSnooze = { ...ana, snoozes: [{ plantId: 'monstera', through: '2026-10-28' }] };
      expect(plan('2026-10-28T18:00:00Z', [morningSnooze]).map((r) => r.plant)).toEqual(['basil']);
      expect(plan('2026-10-29T18:00:00Z', [morningSnooze]).map((r) => r.plant)).toContain('monstera');
    });
  });
});

describe('reminderPlan with Mutes and paused Reminders', () => {
  const bor: ReminderMember = { id: 'bor', reminderTime: '19:00', timeZone: 'Europe/Ljubljana', sent: [] };
  const onTheDueDay = '2026-10-28T18:00:00Z'; // Monstera overdue by 1 day, Basil due today

  it('does not remind a Member of a Plant they muted, but still reminds the others', () => {
    const anaMutedBasil = { ...ana, mutedPlantIds: ['basil'] };

    expect(plan(onTheDueDay, [anaMutedBasil, bor])).toEqual([
      { member: 'ana', plant: 'monstera', day: '2026-10-28', status: { kind: 'overdue', days: 1 } },
      { member: 'bor', plant: 'monstera', day: '2026-10-28', status: { kind: 'overdue', days: 1 } },
      { member: 'bor', plant: 'basil', day: '2026-10-28', status: { kind: 'today' } },
    ]);
  });

  it('sends nothing to a Member who paused their Reminders, but still reminds the others', () => {
    const anaOnHoliday = { ...ana, paused: true };

    expect(plan(onTheDueDay, [anaOnHoliday, bor]).map((r) => r.member)).toEqual(['bor', 'bor']);
  });

  it('reminds a Member again once they resume, of every Plant still due', () => {
    const anaBack = { ...ana, paused: false };

    expect(plan(onTheDueDay, [anaBack]).map((r) => r.plant)).toEqual(['monstera', 'basil']);
  });
});

describe('reminderPlan for a Member who chose the digest', () => {
  const anaDigest: ReminderMember = { ...ana, reminderStyle: 'digest' };
  const onTheDueDay = '2026-10-28T18:00:00Z'; // Monstera overdue by 1 day, Basil due today

  function digests(now: string, members: ReminderMember[], plants: ReminderPlant[] = [monstera, basil]) {
    return reminderPlan({ now, winter: DEFAULT_WINTER, plants, members }).map((r) =>
      r.kind === 'digest'
        ? { member: r.memberId, day: r.day, digest: r.plants.map((p) => [p.plant.id, p.status]) }
        : { member: r.memberId, plant: r.plant.id },
    );
  }

  it('sends one digest listing every due Plant instead of a Reminder for each', () => {
    expect(digests(onTheDueDay, [anaDigest])).toEqual([
      {
        member: 'ana',
        day: '2026-10-28',
        digest: [
          ['monstera', { kind: 'overdue', days: 1 }],
          ['basil', { kind: 'today' }],
        ],
      },
    ]);
  });

  it('keeps per-Plant Reminders for the other Members, as by default', () => {
    const bor: ReminderMember = { id: 'bor', reminderTime: '19:00', timeZone: 'Europe/Ljubljana', sent: [] };

    expect(digests(onTheDueDay, [anaDigest, bor])).toEqual([
      expect.objectContaining({ member: 'ana', digest: expect.any(Array) }),
      { member: 'bor', plant: 'monstera' },
      { member: 'bor', plant: 'basil' },
    ]);
  });

  it('sends no digest when no Plant is due, or before the Reminder time', () => {
    expect(digests(onTheDueDay, [anaDigest], [{ ...monstera, lastWateredAt: '2026-10-28T07:00:00Z' }])).toEqual([]);
    expect(digests('2026-10-28T17:59:00Z', [anaDigest])).toEqual([]);
  });

  it('leaves out the Plants the Member muted or snoozed', () => {
    const muted = { ...anaDigest, mutedPlantIds: ['monstera'] };
    const snoozed = { ...anaDigest, snoozes: [{ plantId: 'basil', through: '2026-10-28' }] };

    expect(digests(onTheDueDay, [muted]).map((r) => r.digest)).toEqual([[['basil', { kind: 'today' }]]]);
    expect(digests(onTheDueDay, [snoozed]).map((r) => r.digest)).toEqual([
      [['monstera', { kind: 'overdue', days: 1 }]],
    ]);
    expect(digests(onTheDueDay, [{ ...muted, mutedPlantIds: ['monstera', 'basil'] }])).toEqual([]);
  });

  it('sends nothing while the Member has paused their Reminders', () => {
    expect(digests(onTheDueDay, [{ ...anaDigest, paused: true }])).toEqual([]);
  });

  it('is sent once a day: Plants already in today’s digest are not sent again', () => {
    const digested = {
      ...anaDigest,
      sent: [
        { plantId: 'monstera', day: '2026-10-28' },
        { plantId: 'basil', day: '2026-10-28' },
      ],
    };

    expect(digests('2026-10-28T20:00:00Z', [digested])).toEqual([]);
    // Still unwatered the next evening: a new digest.
    expect(digests('2026-10-29T18:00:00Z', [digested]).map((r) => r.digest?.length)).toEqual([2]);
  });

  it('holds a Plant that became due after today’s digest for tomorrow’s', () => {
    // Today's digest listed only Monstera; Basil became due since (e.g. a Watering was undone).
    const digested = { ...anaDigest, sent: [{ plantId: 'monstera', day: '2026-10-28' }] };

    expect(digests('2026-10-28T20:00:00Z', [digested])).toEqual([]);
    expect(digests('2026-10-29T18:00:00Z', [digested]).map((r) => r.digest)).toEqual([
      [
        ['monstera', { kind: 'overdue', days: 2 }],
        ['basil', { kind: 'overdue', days: 1 }],
      ],
    ]);
  });
});
