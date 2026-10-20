// Sends the silent pushes that clear a watered Plant's Reminder from the other Members' devices.
// Recording a Watering calls it, and pg_cron every minute while any are still queued.
//
// POST with the service role key as the bearer token. Members can't run it.
// 200 { sent: number }  pushes Expo accepted
// 403 { error: 'forbidden' }
//
// EXPO_PUSH_URL overrides Expo's push address (for a fake). EXPO_ACCESS_TOKEN is needed only if
// the Expo project has enhanced push security turned on.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { EXPO_PUSH_URL, sendWateredPushes } from './send.ts';

const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || !isServiceKey(token)) return json({ error: 'forbidden' }, 403);

  try {
    return json(
      await sendWateredPushes({
        db: admin,
        push: {
          url: Deno.env.get('EXPO_PUSH_URL') || EXPO_PUSH_URL,
          accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || undefined,
        },
      }),
    );
  } catch (e) {
    console.error(`Sending watered pushes failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
});

/** The legacy service role key, or one of the project's secret keys. */
function isServiceKey(token: string): boolean {
  if (token === serviceRoleKey) return true;
  try {
    const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return Object.values(secretKeys).includes(token);
  } catch {
    return false;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
