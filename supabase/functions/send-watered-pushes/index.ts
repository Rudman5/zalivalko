// Sends the pushes that clear a watered Plant's Reminder from the other Members' devices: silent
// ones through Expo push, and through Web Push ones that replace a browser's Reminder.
// Recording a Watering calls it, and pg_cron every minute while any are still queued.
//
// POST with the service role key as the bearer token. Members can't run it.
// 200 { sent: number }  pushes a push service took
// 403 { error: 'forbidden' }
//
// Its push secrets (EXPO_PUSH_URL, EXPO_ACCESS_TOKEN and the VAPID keys) are read by
// pushesFromEnv in _shared/push-devices.ts.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { bearerToken, isServiceKey, json } from '../_shared/http.ts';
import { pushesFromEnv } from '../_shared/push-devices.ts';
import { sendWateredPushes } from './send.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const push = pushesFromEnv((name) => Deno.env.get(name));

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = bearerToken(req);
  if (!token || !isServiceKey(token)) return json({ error: 'forbidden' }, 403);

  try {
    return json(
      await sendWateredPushes({
        db: admin,
        push,
      }),
    );
  } catch (e) {
    console.error(`Sending watered pushes failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
});
