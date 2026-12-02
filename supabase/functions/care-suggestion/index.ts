// The Care suggestion for a Species: a description from Wikipedia and summer and winter
// Watering intervals from Perenual's watering benchmark, cached per Species.
//
// POST { scientificName: string } with a signed-in person's access token.
// 200 { suggestion: { summerIntervalDays, winterIntervalDays, description, descriptionUrl } | null }
//     null means no suggestion is available. descriptionUrl is the Wikipedia page to credit.
// 400 { error: 'species_invalid' }
// 401 { error: 'not_signed_in' }
// 502 { error: 'suggestion_failed' }   Perenual or Wikipedia failed and nothing was found
// 503 { error: 'not_configured' }      the PERENUAL_API_KEY secret isn't set
//
// The Perenual API key goes in Perenual's query string, which is why it stays here, in the
// PERENUAL_API_KEY secret, and never ships in the app. PERENUAL_API_URL and WIKIPEDIA_API_URL
// override the services' addresses (for fakes).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { withCors } from '../_shared/cors.ts';
import { bearerToken, json } from '../_shared/http.ts';
import { readJson } from '../_shared/read-at-most.ts';
import { DatabaseError, OutsideServiceError, suggestCare } from './suggest.ts';

const MAX_NAME_LENGTH = 200;
// Room for the name and JSON quoting; a longer body is refused as species_invalid.
const MAX_BODY_BYTES = 4096;

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// The website calls this from the browser.
Deno.serve(withCors(Deno.env.get('ALLOWED_ORIGIN'), async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = bearerToken(req);
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return json({ error: 'not_signed_in' }, 401);

  const body = (await readJson(req.body, MAX_BODY_BYTES)) as { scientificName?: unknown } | null;
  const scientificName = typeof body?.scientificName === 'string' ? body.scientificName.trim() : '';
  if (!scientificName || scientificName.length > MAX_NAME_LENGTH) return json({ error: 'species_invalid' }, 400);

  const apiKey = Deno.env.get('PERENUAL_API_KEY');
  if (!apiKey) return json({ error: 'not_configured' }, 503);

  try {
    const suggestion = await suggestCare(scientificName, {
      perenual: { url: Deno.env.get('PERENUAL_API_URL') || 'https://perenual.com', apiKey },
      wikipedia: { url: Deno.env.get('WIKIPEDIA_API_URL') || 'https://en.wikipedia.org' },
      db: admin,
    });
    return json({ suggestion });
  } catch (e) {
    // Only errors known to be free of the API key are logged in full; never the raw error,
    // which could quote the request URL.
    if (e instanceof OutsideServiceError) {
      console.error(`Making a Care suggestion failed: ${e.message}`);
      return json({ error: 'suggestion_failed' }, 502);
    }
    if (e instanceof DatabaseError) console.error(`Making a Care suggestion failed: ${e.message}`);
    else console.error(`Making a Care suggestion failed: ${e instanceof Error ? e.name : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
}));
