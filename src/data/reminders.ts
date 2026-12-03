import type { DevicePlatform, ExpoPlatform } from '../notifications/payloads.ts';
import type { Client } from './households.ts';

// The signed-in Member's Reminder settings and the devices their Reminders are pushed to.

export type ReminderSettings = {
  /** `HH:MM`, 24-hour, on the clock of `timeZone`. */
  reminderTime: string;
  /** IANA time zone of the Member's device, e.g. `Europe/Ljubljana`. */
  timeZone: string;
};

export const DEFAULT_REMINDER_TIME = '19:00';

export type ReminderErrorReason =
  | 'not_in_household'
  | 'time_zone_invalid'
  | 'plant_not_found'
  | 'reminder_style_invalid'
  | 'subscription_invalid';

export class ReminderError extends Error {
  constructor(readonly reason: ReminderErrorReason) {
    super(reason);
    this.name = 'ReminderError';
  }
}

function fail(error: { message: string }): never {
  for (const reason of [
    'not_in_household',
    'time_zone_invalid',
    'plant_not_found',
    'reminder_style_invalid',
    'subscription_invalid',
  ] as const) {
    if (error.message === reason) throw new ReminderError(reason);
  }
  throw new Error(error.message);
}

/** The signed-in Member's Reminder settings, or null if they aren't in a Household. */
export async function getMyReminderSettings(client: Client): Promise<ReminderSettings | null> {
  const { data: auth } = await client.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return null;
  const { data, error } = await client
    .from('members')
    .select('reminder_time, time_zone')
    .eq('user_id', me)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  return { reminderTime: data.reminder_time.slice(0, 5), timeZone: data.time_zone };
}

/** Changes the signed-in Member's Reminder time and/or time zone; what's left out stays. */
export async function setMyReminderSettings(
  client: Client,
  settings: Partial<ReminderSettings>,
): Promise<void> {
  const { error } = await client.rpc('set_reminder_settings', {
    reminder_time: settings.reminderTime,
    time_zone: settings.timeZone,
  });
  if (error) fail(error);
}

/** One Reminder per due Plant (the default), or a single daily digest listing them all. */
export type ReminderStyle = 'plant' | 'digest';

/** The signed-in Member's Reminder style; per-Plant if they aren't in a Household. */
export async function getMyReminderStyle(client: Client): Promise<ReminderStyle> {
  const { data: auth } = await client.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return 'plant';
  const { data, error } = await client.from('members').select('reminder_style').eq('user_id', me).maybeSingle();
  if (error) fail(error);
  return data?.reminder_style === 'digest' ? 'digest' : 'plant';
}

/** Changes the signed-in Member's Reminder style. Affects only their own Reminders. */
export async function setMyReminderStyle(client: Client, style: ReminderStyle): Promise<void> {
  const { error } = await client.rpc('set_reminder_style', { reminder_style: style });
  if (error) fail(error);
}

/** An Expo device, by its push token. */
export type Device = { token: string; platform: ExpoPlatform };

/** A registered device. A browser's token is its push subscription's endpoint. */
export type RegisteredDevice = { token: string; platform: DevicePlatform };

/** A browser's push subscription, as `PushSubscription.toJSON()` gives it. */
export type WebPushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/**
 * Registers this device's Expo push token so the signed-in Member's Reminders reach it. If
 * another person was signed in on this device before, it stops getting theirs.
 */
export async function registerDevice(client: Client, device: Device): Promise<void> {
  const { error } = await client.rpc('register_device', device);
  if (error) fail(error);
}

/**
 * Registers this browser's push subscription so the signed-in Member's Reminders reach it
 * through Web Push. As with `registerDevice`, it moves to whoever registers it last.
 */
export async function registerWebDevice(client: Client, subscription: WebPushSubscription): Promise<void> {
  const { error } = await client.rpc('register_web_device', {
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
  });
  if (error) fail(error);
}

/** Stops Reminders reaching this device (an Expo token or a browser's endpoint), e.g. when signing out. */
export async function unregisterDevice(client: Client, token: string): Promise<void> {
  const { error } = await client.from('devices').delete().eq('token', token);
  if (error) fail(error);
}

/** The signed-in Member's registered devices. */
export async function listMyDevices(client: Client): Promise<RegisteredDevice[]> {
  const { data, error } = await client.from('devices').select('token, platform').order('updated_at');
  if (error) fail(error);
  return data.map((d) => ({ token: d.token, platform: d.platform as DevicePlatform }));
}

/** A Tomorrow tap: no Reminder for the Plant on the Member's days up to `through`. */
export type Snooze = { plantId: string; through: string };

/**
 * Tomorrow on a Reminder: the signed-in Member gets no Reminder for this Plant through
 * `through` (`YYYY-MM-DD`, the day they tapped, on their clock), so the next comes at their
 * Reminder time after it. Other Members still get theirs. Tapping again moves it on.
 */
export async function snoozeReminder(client: Client, plantId: string, through: string): Promise<void> {
  const { error } = await client.rpc('snooze_reminder', { plant_id: plantId, through });
  if (error) fail(error);
}

/** The signed-in Member's snoozes. */
export async function listMySnoozes(client: Client): Promise<Snooze[]> {
  const { data, error } = await client.from('reminder_snoozes').select('plant_id, through').order('plant_id');
  if (error) fail(error);
  return data.map((s) => ({ plantId: s.plant_id, through: s.through }));
}
