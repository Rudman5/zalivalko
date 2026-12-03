// Sends the pushes that clear a watered Plant's Reminder from the other Members' devices: silent
// ones through Expo push, and through Web Push ones that replace a browser's Reminder.
// Recording a Watering calls it, and pg_cron every minute while any are still queued.
//
// POST with the service role key as the bearer token. Members can't run it.
// 200 { sent: number }  pushes a push service took
// 403 { error: 'forbidden' }
//
// EXPO_PUSH_URL overrides Expo's push address (for a fake). EXPO_ACCESS_TOKEN is needed only if
// the Expo project has enhanced push security turned on. VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and
// VAPID_SUBJECT are as for send-reminders; without the keys browsers get nothing.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { bearerToken, isServiceKey, json } from '../_shared/http.ts';
import { vapidFromEnv } from '../_shared/push-devices.ts';
import { EXPO_PUSH_URL, sendWateredPushes } from './send.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const vapid = vapidFromEnv((name) => Deno.env.get(name));

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = bearerToken(req);
  if (!token || !isServiceKey(token)) return json({ error: 'forbidden' }, 403);

  try {
    return json(
      await sendWateredPushes({
        db: admin,
        push: {
          expo: {
            url: Deno.env.get('EXPO_PUSH_URL') || EXPO_PUSH_URL,
            accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || undefined,
          },
          web: vapid ? { vapid } : null,
        },
      }),
    );
  } catch (e) {
    console.error(`Sending watered pushes failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
});
