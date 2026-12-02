import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold, leaveHousehold } from '../../src/data/households.ts';
import {
  getMyReminderSettings,
  getMyReminderStyle,
  listMyDevices,
  registerDevice,
  registerWebDevice,
  ReminderError,
  setMyReminderSettings,
  setMyReminderStyle,
  unregisterDevice,
} from '../../src/data/reminders.ts';
import { resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

async function flatWithTwoMembers() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  return { ana, bor };
}

describe('Reminder time', () => {
  it('is 19:00 for a new Member', async () => {
    const { bor } = await flatWithTwoMembers();
    expect((await getMyReminderSettings(bor.client))?.reminderTime).toBe('19:00');
  });

  it('can be changed by the Member, with their device’s time zone, without touching anyone else’s', async () => {
    const { ana, bor } = await flatWithTwoMembers();

    await setMyReminderSettings(bor.client, { reminderTime: '07:45', timeZone: 'Europe/Ljubljana' });
    await setMyReminderSettings(bor.client, { reminderTime: '08:15' });

    expect(await getMyReminderSettings(bor.client)).toEqual({ reminderTime: '08:15', timeZone: 'Europe/Ljubljana' });
    expect((await getMyReminderSettings(ana.client))?.reminderTime).toBe('19:00');
  });

  it('refuses a time zone that does not exist', async () => {
    const { bor } = await flatWithTwoMembers();
    await expect(setMyReminderSettings(bor.client, { timeZone: 'Mars/Olympus' })).rejects.toEqual(
      new ReminderError('time_zone_invalid'),
    );
  });
});

describe('Reminder style', () => {
  it('is one Reminder per due Plant for a new Member', async () => {
    const { bor } = await flatWithTwoMembers();
    expect(await getMyReminderStyle(bor.client)).toBe('plant');
  });

  it('can be switched to the digest and back by the Member, without touching anyone else’s', async () => {
    const { ana, bor } = await flatWithTwoMembers();

    await setMyReminderStyle(bor.client, 'digest');
    expect(await getMyReminderStyle(bor.client)).toBe('digest');
    expect(await getMyReminderStyle(ana.client)).toBe('plant');

    await setMyReminderStyle(bor.client, 'plant');
    expect(await getMyReminderStyle(bor.client)).toBe('plant');
  });

  it('cannot be changed for another Member by writing the table directly', async () => {
    const { ana, bor } = await flatWithTwoMembers();

    await ana.client.from('members').update({ reminder_style: 'digest' }).eq('user_id', bor.id);

    expect(await getMyReminderStyle(bor.client)).toBe('plant');
  });

  it('refuses a style that does not exist', async () => {
    const { bor } = await flatWithTwoMembers();
    await expect(setMyReminderStyle(bor.client, 'weekly' as 'digest')).rejects.toEqual(
      new ReminderError('reminder_style_invalid'),
    );
    expect(await getMyReminderStyle(bor.client)).toBe('plant');
  });

  it('is refused for a person who is not in a Household', async () => {
    const loner = await signInAsNewPerson();
    await expect(setMyReminderStyle(loner.client, 'digest')).rejects.toEqual(new ReminderError('not_in_household'));
  });
});

describe('registering a device for Reminders', () => {
  it('lets a Member see and remove only their own devices', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana]', platform: 'android' });
    await registerDevice(bor.client, { token: 'ExponentPushToken[bor]', platform: 'ios' });

    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana]', platform: 'android' }]);
    // Removing someone else's device does nothing.
    await unregisterDevice(ana.client, 'ExponentPushToken[bor]');
    expect(await listMyDevices(bor.client)).toHaveLength(1);

    await unregisterDevice(ana.client, 'ExponentPushToken[ana]');
    expect(await listMyDevices(ana.client)).toEqual([]);
  });

  it('registers the same device twice only once', async () => {
    const { ana } = await flatWithTwoMembers();
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana]', platform: 'android' });
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana]', platform: 'android' });
    expect(await listMyDevices(ana.client)).toHaveLength(1);
  });

  it('moves a device to whoever signs in on it next', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    await registerDevice(ana.client, { token: 'ExponentPushToken[shared]', platform: 'android' });

    await registerDevice(bor.client, { token: 'ExponentPushToken[shared]', platform: 'android' });

    expect(await listMyDevices(ana.client)).toEqual([]);
    expect(await listMyDevices(bor.client)).toEqual([{ token: 'ExponentPushToken[shared]', platform: 'android' }]);
  });

  it('is refused for a person who is not in a Household', async () => {
    const loner = await signInAsNewPerson();
    await expect(
      registerDevice(loner.client, { token: 'ExponentPushToken[loner]', platform: 'android' }),
    ).rejects.toEqual(new ReminderError('not_in_household'));
  });
});

describe('registering a browser for Reminders', () => {
  // A browser's push subscription, as PushSubscription.toJSON() gives it. Real endpoints run
  // to several hundred characters.
  function subscription(id: string) {
    return {
      endpoint: `https://web.push.apple.com/${id}${'x'.repeat(600)}`,
      keys: {
        p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
    };
  }

  it('lets a Member register a browser, see only their own, and remove it on signing out', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    const anasIphone = subscription('ana');
    await registerWebDevice(ana.client, anasIphone);
    await registerWebDevice(bor.client, subscription('bor'));
    await registerDevice(ana.client, { token: 'ExponentPushToken[ana]', platform: 'android' });

    expect(await listMyDevices(ana.client)).toEqual([
      { token: anasIphone.endpoint, platform: 'web' },
      { token: 'ExponentPushToken[ana]', platform: 'android' },
    ]);
    // Removing someone else's browser does nothing.
    await unregisterDevice(ana.client, subscription('bor').endpoint);
    expect(await listMyDevices(bor.client)).toHaveLength(1);

    await unregisterDevice(ana.client, anasIphone.endpoint);
    expect(await listMyDevices(ana.client)).toEqual([{ token: 'ExponentPushToken[ana]', platform: 'android' }]);
  });

  it('moves a browser to whoever registers it next', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    await registerWebDevice(ana.client, subscription('shared'));

    await registerWebDevice(bor.client, subscription('shared'));

    expect(await listMyDevices(ana.client)).toEqual([]);
    expect(await listMyDevices(bor.client)).toEqual([{ token: subscription('shared').endpoint, platform: 'web' }]);
  });

  it('is refused for a person who is not in a Household', async () => {
    const loner = await signInAsNewPerson();
    await expect(registerWebDevice(loner.client, subscription('loner'))).rejects.toEqual(
      new ReminderError('not_in_household'),
    );
  });

  it('refuses something that is not a browser push subscription', async () => {
    const { ana } = await flatWithTwoMembers();
    const good = subscription('ana');
    for (const bad of [
      { ...good, endpoint: 'http://web.push.apple.com/ana' },
      { ...good, endpoint: `https://web.push.apple.com/${'x'.repeat(3000)}` },
      { ...good, keys: { ...good.keys, p256dh: 'not a key' } },
      { ...good, keys: { ...good.keys, auth: '' } },
    ]) {
      await expect(registerWebDevice(ana.client, bad)).rejects.toEqual(new ReminderError('subscription_invalid'));
    }
    expect(await listMyDevices(ana.client)).toEqual([]);
  });

  it('accepts only the browsers’ own push services, so Reminders are never posted anywhere else', async () => {
    const { ana } = await flatWithTwoMembers();
    const { keys } = subscription('ana');
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://web.push.apple.com/QGx1',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYA',
    ]) {
      await registerWebDevice(ana.client, { endpoint, keys });
    }
    expect(await listMyDevices(ana.client)).toHaveLength(4);

    for (const endpoint of [
      'https://attacker.example/push',
      'https://127.0.0.1/push',
      'https://[::1]/push',
      'https://kong:8000/rest/v1/',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://me@fcm.googleapis.com/fcm/send/abc',
      'https://evilfcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.com/fcm/send/abc',
      'https://evilfcm.googleapis.com.attacker.com/x',
      'https://push.apple.com/x',
    ]) {
      await expect(registerWebDevice(ana.client, { endpoint, keys }), endpoint).rejects.toEqual(
        new ReminderError('subscription_invalid'),
      );
    }
    expect(await listMyDevices(ana.client)).toHaveLength(4);
  });

  it('forgets the Member’s browsers when they leave the Household', async () => {
    const { ana, bor } = await flatWithTwoMembers();
    await registerWebDevice(bor.client, subscription('bor'));
    await registerWebDevice(ana.client, subscription('ana'));

    await leaveHousehold(bor.client);

    expect(await listMyDevices(bor.client)).toEqual([]);
    expect(await listMyDevices(ana.client)).toHaveLength(1);
  });
});
