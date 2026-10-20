import type { Client } from './households.ts';

// The signed-in Member's Reminder settings and the devices their Reminders are pushed to.

export type ReminderSettings = {
  /** `HH:MM`, 24-hour, on the clock of `timeZone`. */
  reminderTime: string;
  /** IANA time zone of the Member's device, e.g. `Europe/Ljubljana`. */
  timeZone: string;
};

export const DEFAULT_REMINDER_TIME = '19:00';

export type ReminderErrorReason = 'not_in_household' | 'time_zone_invalid';

export class ReminderError extends Error {
  constructor(readonly reason: ReminderErrorReason) {
    super(reason);
    this.name = 'ReminderError';
  }
}

function fail(error: { message: string }): never {
  for (const reason of ['not_in_household', 'time_zone_invalid'] as const) {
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

export type Device = { token: string; platform: 'android' | 'ios' };

/**
 * Registers this device's Expo push token so the signed-in Member's Reminders reach it. If
 * another person was signed in on this device before, it stops getting theirs.
 */
export async function registerDevice(client: Client, device: Device): Promise<void> {
  const { error } = await client.rpc('register_device', device);
  if (error) fail(error);
}

/** Stops Reminders reaching this device, e.g. when signing out. */
export async function unregisterDevice(client: Client, token: string): Promise<void> {
  const { error } = await client.from('devices').delete().eq('token', token);
  if (error) fail(error);
}

/** The signed-in Member's registered devices. */
export async function listMyDevices(client: Client): Promise<Device[]> {
  const { data, error } = await client.from('devices').select('token, platform').order('updated_at');
  if (error) fail(error);
  return data.map((d) => ({ token: d.token, platform: d.platform as Device['platform'] }));
}
