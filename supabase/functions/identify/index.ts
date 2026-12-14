// Identification: which Species a photo of a Plant shows, according to Pl@ntNet. Used when a
// Member photographs a new Plant, and when they replace a Plant's photo (the Species check).
//
// POST the photo's bytes as the body, with content-type image/jpeg or image/png, and the
// Member's access token. The photo is only passed on to Pl@ntNet, never stored.
// 200 { candidates: Candidate[] }        the top 3, most likely first; none if Pl@ntNet
//                                        recognises nothing (see identify.ts)
// 400 { error: 'photo_invalid' }         empty, too big, or not JPEG or PNG
// 401 { error: 'not_signed_in' }
// 403 { error: 'not_a_member' }          signed in but in no Household
// 502 { error: 'plantnet_failed', status } Pl@ntNet refused, failed or couldn't be reached (0)
// 503 { error: 'not_configured' }        the PLANTNET_API_KEY secret isn't set
//
// The Pl@ntNet API key goes in Pl@ntNet's query string, which is why it stays here, in the
// PLANTNET_API_KEY secret, and never ships in the app. PLANTNET_API_URL overrides
// Pl@ntNet's address (for a fake).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { withCors } from '../_shared/cors.ts';
import { bearerToken, json, serviceKey } from '../_shared/http.ts';
import { readAtMost } from '../_shared/read-at-most.ts';
import { identifySpecies, OutsideServiceError } from './identify.ts';

const PHOTO_TYPES = ['image/jpeg', 'image/png'];
// The app sends JPEGs of at most 1600 pixels a side, well under this.
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  serviceKey(),
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// The website calls this from the browser.
Deno.serve(withCors(Deno.env.get('ALLOWED_ORIGIN'), async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = bearerToken(req);
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return json({ error: 'not_signed_in' }, 401);

  // Pl@ntNet's daily limit is shared by everyone, so only Members may spend it.
  // A person can be in several Households: any one will do.
  const { data: member, error: memberError } = await admin
    .from('members')
    .select('household_id')
    .eq('user_id', auth.user.id)
    .limit(1)
    .maybeSingle();
  if (memberError) {
    console.error(`Identification failed: ${memberError.message}`);
    return json({ error: 'internal' }, 500);
  }
  if (!member) return json({ error: 'not_a_member' }, 403);

  const contentType = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  // Only an early answer: a chunked body has no Content-Length, so readAtMost enforces the limit.
  const declaredLength = Number(req.headers.get('content-length') ?? '0');
  if (!PHOTO_TYPES.includes(contentType) || declaredLength > MAX_PHOTO_BYTES) {
    await req.body?.cancel().catch(() => {});
    return json({ error: 'photo_invalid' }, 400);
  }
  const bytes = await readAtMost(req.body, MAX_PHOTO_BYTES);
  if (!bytes || bytes.byteLength === 0) return json({ error: 'photo_invalid' }, 400);

  const apiKey = Deno.env.get('PLANTNET_API_KEY');
  if (!apiKey) return json({ error: 'not_configured' }, 503);
  const url = Deno.env.get('PLANTNET_API_URL') || 'https://my-api.plantnet.org';

  try {
    const candidates = await identifySpecies({ plantnet: { url, apiKey }, photo: { bytes, contentType } });
    return json({ candidates });
  } catch (e) {
    // Only OutsideServiceError is known to be free of the API key; never log the raw error.
    if (e instanceof OutsideServiceError) {
      console.error(`Identification failed: ${e.message}`);
      return json({ error: 'plantnet_failed', status: e.status }, 502);
    }
    console.error(`Identification failed: ${e instanceof Error ? e.name : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
}));
