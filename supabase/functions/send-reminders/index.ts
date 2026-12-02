// Sends the Reminders that are due now, through Expo push and Web Push. pg_cron calls it every
// 5 minutes.
//
// POST with the service role key as the bearer token. Members can't run it.
// 200 { sent: number }  Reminders that reached at least one device
// 403 { error: 'forbidden' }
//
// EXPO_PUSH_URL overrides Expo's push address (for a fake). EXPO_ACCESS_TOKEN is needed only if
// the Expo project has enhanced push security turned on. VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY
// are the Web Push key pair (base64url, from `pnpm vapid:keys`); without them browsers get
// nothing. VAPID_SUBJECT is the contact push services see (default: the website).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { bearerToken, isServiceKey, json } from '../_shared/http.ts';
import { vapidFromEnv } from '../_shared/push-devices.ts';
import { EXPO_PUSH_URL, sendReminders } from './send.ts';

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
      await sendReminders({
        db: admin,
        push: {
          expo: {
            url: Deno.env.get('EXPO_PUSH_URL') || EXPO_PUSH_URL,
            accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || undefined,
          },
          web: vapid ? { vapid } : null,
        },
        now: new Date().toISOString(),
      }),
    );
  } catch (e) {
    console.error(`Sending Reminders failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
});
