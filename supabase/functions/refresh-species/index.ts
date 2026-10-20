// Refreshes the cached copy of Pl@ntNet's species list that Members search for a Plant's
// Species. Run it once after setting up a project, then periodically (see README).
//
// POST with the service role key as the bearer token. Members can't run it.
// 200 { species: number }               how many species the list now has
// 403 { error: 'forbidden' }
// 502 { error: 'plantnet_failed', status } Pl@ntNet refused or failed; the old list is kept
// 503 { error: 'not_configured' }        the PLANTNET_API_KEY secret isn't set
//
// The Pl@ntNet API key goes in Pl@ntNet's query string, which is why it stays here, in the
// PLANTNET_API_KEY secret, and never ships in the app. PLANTNET_API_URL overrides
// Pl@ntNet's address (for a fake).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { PlantNetError, refreshSpeciesList, SpeciesDatabaseError } from './refresh.ts';

const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || !isServiceKey(token)) return json({ error: 'forbidden' }, 403);

  const apiKey = Deno.env.get('PLANTNET_API_KEY');
  if (!apiKey) return json({ error: 'not_configured' }, 503);
  const url = Deno.env.get('PLANTNET_API_URL') || 'https://my-api.plantnet.org';

  try {
    return json(await refreshSpeciesList({ plantnet: { url, apiKey }, db: admin }));
  } catch (e) {
    // Only errors known to be free of the API key are logged in full; never the raw error,
    // which could quote the request URL.
    if (e instanceof PlantNetError) {
      console.error(`Refreshing the species list failed: ${e.message}`);
      return json({ error: 'plantnet_failed', status: e.status }, 502);
    }
    if (e instanceof SpeciesDatabaseError) console.error(`Refreshing the species list failed: ${e.message}`);
    else console.error(`Refreshing the species list failed: ${e instanceof Error ? e.name : 'unknown error'}`);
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
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
