// Sends the Reminders that are due now, through Expo push. pg_cron calls it every 5 minutes.
//
// POST with the header `x-cron-secret: <CRON_SECRET>`.
// 200 { sent: number }  (Reminders delivered to at least one device)
// 403 { error: 'forbidden' }
//
// The Watering rules' Reminder plan decides what to send. Each Reminder is first claimed in
// reminders_sent (Member, Plant, Member's day), so overlapping runs never send it twice; a
// claim whose push failed on every device is released, so the next run retries it.
//
// EXPO_PUSH_URL overrides Expo's push endpoint (tests point it at a fake). EXPO_ACCESS_TOKEN
// is needed only if the Expo project has enhanced push security turned on.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { strings } from '../../../src/strings.ts';
import {
  DEFAULT_WINTER,
  reminderPlan,
  type Reminder,
  type ReminderMember,
  type ReminderPlant,
} from '../../../src/watering-rules/index.ts';

const PUSH_URL = Deno.env.get('EXPO_PUSH_URL') ?? 'https://exp.host/--/api/v2/push/send';
const PUSH_BATCH = 100; // Expo's limit per request
const CHANNEL_ID = 'reminders'; // created by the app
const CATEGORY_ID = 'reminder';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Plant = ReminderPlant & { name: string; roomName: string };
type Member = ReminderMember & { devices: string[] };
type HouseholdState = { household_id: string; members: Member[]; plants: (Plant & { lastWateredAt: string | null })[] };

type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: { type: 'reminder'; plantId: string };
  channelId: string;
  categoryId: string;
  priority: 'high';
  sound: 'default';
};
type PushTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'forbidden' }, 403);

  const { data: households, error } = await admin.rpc('reminder_job_state');
  if (error) {
    console.error('reminder_job_state failed', error);
    return json({ error: 'internal' }, 500);
  }

  const now = new Date().toISOString();
  const reminders: { reminder: Reminder<Plant>; devices: string[] }[] = [];
  for (const state of households as HouseholdState[]) {
    const plants = state.plants.filter((p): p is Plant => p.lastWateredAt !== null);
    // TODO(ticket 08): use the Household's own Winter dates once they are stored.
    const planned = reminderPlan({ now, winter: DEFAULT_WINTER, plants, members: state.members });
    const devices = new Map(state.members.map((m) => [m.id, m.devices]));
    for (const reminder of planned) reminders.push({ reminder, devices: devices.get(reminder.memberId) ?? [] });
  }

  const claimed = await claim(reminders.map((r) => r.reminder));
  const toSend = reminders.filter((r) => claimed.has(key(r.reminder)));
  const messages: { reminder: Reminder<Plant>; message: PushMessage }[] = toSend.flatMap(({ reminder, devices }) =>
    devices.map((to) => ({ reminder, message: toMessage(reminder, to) })),
  );

  const delivered = new Set<string>();
  const unregistered: string[] = [];
  for (let i = 0; i < messages.length; i += PUSH_BATCH) {
    const batch = messages.slice(i, i + PUSH_BATCH);
    const tickets = await push(batch.map((m) => m.message));
    batch.forEach(({ reminder, message }, j) => {
      const ticket = tickets?.[j];
      if (ticket?.status === 'ok') delivered.add(key(reminder));
      else if (ticket?.status === 'error') {
        if (ticket.details?.error === 'DeviceNotRegistered') unregistered.push(message.to);
        else console.error('Push refused', ticket.message);
      }
    });
  }

  if (unregistered.length > 0) await admin.from('devices').delete().in('token', unregistered);
  await release(toSend.map((r) => r.reminder).filter((r) => !delivered.has(key(r))));
  // Only the last few days are needed to avoid duplicates.
  await admin.from('reminders_sent').delete().lt('sent_at', new Date(Date.now() - 7 * 86_400_000).toISOString());

  return json({ sent: delivered.size });
});

function key(r: Reminder): string {
  return `${r.memberId}/${r.plant.id}/${r.day}`;
}

/** Records the Reminders as sent, returning the keys of those no other run had already sent. */
async function claim(reminders: Reminder[]): Promise<Set<string>> {
  if (reminders.length === 0) return new Set();
  const { data, error } = await admin
    .from('reminders_sent')
    .upsert(
      reminders.map((r) => ({ member_id: r.memberId, plant_id: r.plant.id, day: r.day })),
      { onConflict: 'member_id,plant_id,day', ignoreDuplicates: true },
    )
    .select('member_id, plant_id, day');
  if (error) throw error;
  return new Set(data.map((row) => `${row.member_id}/${row.plant_id}/${row.day}`));
}

async function release(reminders: Reminder[]): Promise<void> {
  for (const r of reminders) {
    const { error } = await admin
      .from('reminders_sent')
      .delete()
      .match({ member_id: r.memberId, plant_id: r.plant.id, day: r.day });
    if (error) console.error('Could not release a failed Reminder', error);
  }
}

function toMessage(reminder: Reminder<Plant>, to: string): PushMessage {
  return {
    to,
    title: strings.reminders.title(reminder.plant.name),
    body: strings.reminders.body(reminder.plant.roomName, reminder.status),
    data: { type: 'reminder', plantId: reminder.plant.id },
    channelId: CHANNEL_ID,
    categoryId: CATEGORY_ID,
    priority: 'high',
    sound: 'default',
  };
}

/** Sends one batch; returns a ticket per message, or null if the push service couldn't be reached. */
async function push(messages: PushMessage[]): Promise<PushTicket[] | null> {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const response = await fetch(PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
    if (!response.ok) {
      console.error('Push service answered', response.status, await response.text());
      return null;
    }
    const body = await response.json();
    return Array.isArray(body?.data) ? body.data : null;
  } catch (e) {
    console.error('Push service unreachable', e);
    return null;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
